"""Leakage-safe train/test splitting, training-only preprocessing, and feature engineering service."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from app.core.exceptions import StudioError
from app.schemas.splitting_features import (
    DerivedFeatureCatalogItem,
    DerivedFeatureName,
    FeaturePreviewResponse,
    FeaturePreviewSample,
    PreprocessingPreviewRow,
    SplitConfigRequest,
    SplitHistogramComparisonBin,
    SplitLocationDistribution,
    SplitTargetSummary,
    TransformationColumnInfo,
)
from app.services.dataset_generator import FEATURE_COLUMNS, TARGET_COLUMN

SCALING_EXPLANATION = (
    "Feature scaling (standardisation or min-max normalisation) is intentionally omitted for "
    "DecisionTreeRegressor. Decision trees partition data using axis-aligned threshold rules "
    "(e.g., area_sqm <= 142.5) that depend only on the rank ordering of each feature, so "
    "monotonic rescaling leaves tree splits and predictions mathematically unchanged while "
    "making split thresholds harder to interpret in real-world units."
)

LEAKAGE_GUARD_NOTE = (
    "Data is split into training and test subsets BEFORE fitting any imputer or encoder. "
    "Median fill values, modal categories, and one-hot vocabulary are learned exclusively "
    "from X_train and then applied to X_test via .transform()."
)

DERIVED_FEATURE_SPECS: dict[DerivedFeatureName, dict[str, Any]] = {
    "area_per_bedroom": {
        "label": "Area per Bedroom",
        "kind": "numeric",
        "formula": "area_sqm / bedrooms",
        "description": "Average floor space per bedroom, capturing room spaciousness.",
        "source_columns": ["area_sqm", "bedrooms"],
        "guard_rule": "Returns NaN (imputed by training median) if area_sqm <= 0, bedrooms <= 0, or either input is missing.",
    },
    "bathrooms_per_bedroom": {
        "label": "Bathrooms per Bedroom",
        "kind": "numeric",
        "formula": "bathrooms / bedrooms",
        "description": "Ratio of bathrooms to bedrooms, distinguishing luxury layouts from compact homes.",
        "source_columns": ["bathrooms", "bedrooms"],
        "guard_rule": "Returns NaN (imputed by training median) if bathrooms < 0, bedrooms <= 0, or either input is missing.",
    },
    "property_age_group": {
        "label": "Property Age Group",
        "kind": "categorical",
        "formula": "Bin(property_age): 0-5 New | 6-15 Modern | 16-35 Established | 36+ Vintage",
        "description": "Groups continuous building age into interpretable depreciation brackets.",
        "source_columns": ["property_age"],
        "guard_rule": "Returns NaN (imputed by training mode + one-hot encoded) if property_age < 0 or missing.",
    },
    "distance_category": {
        "label": "Distance Category",
        "kind": "categorical",
        "formula": "Bin(distance_to_city_centre): <5 Core | 5-12 Inner | 12-25 Outer | 25+ Peripheral",
        "description": "Categorises commute proximity into urban/suburban concentric rings.",
        "source_columns": ["distance_to_city_centre"],
        "guard_rule": "Returns NaN (imputed by training mode + one-hot encoded) if distance < 0 or missing.",
    },
}


def _safe_float(val: float, digits: int = 2) -> float:
    if math.isnan(val) or math.isinf(val):
        return 0.0
    return round(float(val), digits)


def _clean_json_val(val: Any) -> Any:
    if pd.isna(val):
        return None
    if isinstance(val, (np.floating, float)):
        return round(float(val), 2)
    if isinstance(val, (np.integer, int)):
        return int(val)
    return str(val)


def compute_derived_series(df: pd.DataFrame, feature_name: DerivedFeatureName) -> tuple[pd.Series, int]:
    """Compute a single derived feature with strict zero/invalid/missing guards.

    Returns (series, guarded_count) where guarded_count is the number of rows that
    had missing, zero-denominator, or out-of-domain inputs and were safely mapped to NaN.
    """
    if feature_name == "area_per_bedroom":
        area = pd.to_numeric(df["area_sqm"], errors="coerce")
        beds = pd.to_numeric(df["bedrooms"], errors="coerce")
        valid_mask = area.notna() & beds.notna() & (area > 0) & (beds > 0)
        result = pd.Series(np.nan, index=df.index, dtype="float64")
        result.loc[valid_mask] = (area.loc[valid_mask] / beds.loc[valid_mask]).round(2)
        return result, int((~valid_mask).sum())

    if feature_name == "bathrooms_per_bedroom":
        baths = pd.to_numeric(df["bathrooms"], errors="coerce")
        beds = pd.to_numeric(df["bedrooms"], errors="coerce")
        valid_mask = baths.notna() & beds.notna() & (baths >= 0) & (beds > 0)
        result = pd.Series(np.nan, index=df.index, dtype="float64")
        result.loc[valid_mask] = (baths.loc[valid_mask] / beds.loc[valid_mask]).round(3)
        return result, int((~valid_mask).sum())

    if feature_name == "property_age_group":
        age = pd.to_numeric(df["property_age"], errors="coerce")
        valid_mask = age.notna() & (age >= 0)
        result = pd.Series(np.nan, index=df.index, dtype="object")
        valid_age = age.loc[valid_mask]
        bins = [-0.01, 5.0, 15.0, 35.0, float("inf")]
        labels = ["New (0-5 yrs)", "Modern (6-15 yrs)", "Established (16-35 yrs)", "Vintage (36+ yrs)"]
        result.loc[valid_mask] = pd.cut(valid_age, bins=bins, labels=labels).astype(str)
        return result, int((~valid_mask).sum())

    if feature_name == "distance_category":
        dist = pd.to_numeric(df["distance_to_city_centre"], errors="coerce")
        valid_mask = dist.notna() & (dist >= 0)
        result = pd.Series(np.nan, index=df.index, dtype="object")
        valid_dist = dist.loc[valid_mask]
        bins = [-0.01, 5.0, 12.0, 25.0, float("inf")]
        labels = ["Core (<5 km)", "Inner (5-12 km)", "Outer (12-25 km)", "Peripheral (25+ km)"]
        result.loc[valid_mask] = pd.cut(valid_dist, bins=bins, labels=labels).astype(str)
        return result, int((~valid_mask).sum())

    raise StudioError(f"Unknown derived feature '{feature_name}'.", status_code=422)


def apply_derived_features_to_frame(
    df: pd.DataFrame,
    derived_features: list[DerivedFeatureName],
) -> pd.DataFrame:
    """Return a copy of df with all requested derived features appended."""
    out = df.copy()
    for fname in derived_features:
        series, _ = compute_derived_series(out, fname)
        out[fname] = series
    return out


def build_and_fit_preprocessor(
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
    *,
    apply_scaling: bool = False,
) -> dict[str, Any]:
    """Fit leakage-safe ColumnTransformer strictly on X_train, then transform both splits."""
    numeric_cols = [c for c in X_train.columns if pd.api.types.is_numeric_dtype(X_train[c])]
    categorical_cols = [c for c in X_train.columns if c not in numeric_cols]

    transformers: list[tuple[str, Any, list[str]]] = []
    if numeric_cols:
        num_steps: list[tuple[str, Any]] = [("imputer", SimpleImputer(strategy="median"))]
        if apply_scaling:
            num_steps.append(("scaler", StandardScaler()))
        num_pipe = Pipeline(steps=num_steps)
        transformers.append(("num", num_pipe, numeric_cols))

    if categorical_cols:
        cat_pipe = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="most_frequent")),
                ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
            ]
        )
        transformers.append(("cat", cat_pipe, categorical_cols))

    preprocessor = ColumnTransformer(
        transformers=transformers,
        remainder="drop",
        verbose_feature_names_out=False,
    )

    # CRITICAL: Fit ONLY on X_train to guarantee zero data leakage from X_test
    X_train_enc = preprocessor.fit_transform(X_train)
    X_test_enc = preprocessor.transform(X_test)
    encoded_feature_names = [str(name) for name in preprocessor.get_feature_names_out()]

    # Extract transparent transformation metadata learned strictly from X_train
    transformation_infos: list[TransformationColumnInfo] = []
    if numeric_cols:
        num_imputer: SimpleImputer = preprocessor.named_transformers_["num"].named_steps["imputer"]
        for idx, col in enumerate(numeric_cols):
            stat = num_imputer.statistics_[idx]
            transformation_infos.append(
                TransformationColumnInfo(
                    source_column=col,
                    kind="numeric",
                    imputer_strategy="median (fitted on train only)",
                    learned_fill_value=_clean_json_val(stat),
                    encoder=(
                        "StandardScaler (fitted on train only)"
                        if apply_scaling
                        else "none (tree-based / unscaled; distance models auto-scale in Phase 6)"
                    ),
                    output_columns=[col],
                )
            )

    if categorical_cols:
        cat_pipe_fitted: Pipeline = preprocessor.named_transformers_["cat"]
        cat_imputer: SimpleImputer = cat_pipe_fitted.named_steps["imputer"]
        cat_ohe: OneHotEncoder = cat_pipe_fitted.named_steps["onehot"]
        for idx, col in enumerate(categorical_cols):
            fill_val = cat_imputer.statistics_[idx]
            cats = [str(c) for c in cat_ohe.categories_[idx]]
            out_cols = [f"{col}_{c}" for c in cats]
            transformation_infos.append(
                TransformationColumnInfo(
                    source_column=col,
                    kind="categorical",
                    imputer_strategy="most_frequent (fitted on train only)",
                    learned_fill_value=_clean_json_val(fill_val),
                    encoder="OneHotEncoder(handle_unknown='ignore')",
                    output_columns=out_cols,
                )
            )

    return {
        "preprocessor": preprocessor,
        "numeric_features": numeric_cols,
        "categorical_features": categorical_cols,
        "encoded_feature_names": encoded_feature_names,
        "X_train_encoded": np.asarray(X_train_enc, dtype=float),
        "X_test_encoded": np.asarray(X_test_enc, dtype=float),
        "transformations": transformation_infos,
    }


def build_preview_rows(
    X_df: pd.DataFrame,
    X_encoded: np.ndarray,
    encoded_names: list[str],
    limit: int = 8,
) -> list[PreprocessingPreviewRow]:
    rows: list[PreprocessingPreviewRow] = []
    n = min(limit, len(X_df))
    for i in range(n):
        orig_row = {col: _clean_json_val(X_df.iloc[i][col]) for col in X_df.columns}
        enc_row = {
            encoded_names[j]: round(float(X_encoded[i, j]), 3)
            for j in range(len(encoded_names))
        }
        rows.append(
            PreprocessingPreviewRow(
                row_index=i + 1,
                original=orig_row,
                encoded=enc_row,
            )
        )
    return rows


def execute_train_test_split_and_preprocess(
    df: pd.DataFrame,
    config: SplitConfigRequest,
    *,
    task_type: str = "regression",
    target_column: str | None = TARGET_COLUMN,
    ignored_columns: list[str] | None = None,
) -> dict[str, Any]:
    """Separate target (if supervised), split into train/test, and fit training-only preprocessing."""
    total_before = int(len(df))
    ignored = set(ignored_columns or [])

    if task_type == "clustering" or target_column is None:
        usable = df.copy().reset_index(drop=True)
        dropped_target = 0
        base_features = [c for c in usable.columns if c not in ignored]
        if len(usable) < 12:
            raise StudioError(
                "Dataset has fewer than 12 rows and cannot be split.",
                code="insufficient_rows",
                status_code=422,
            )
        X = usable[base_features].copy()
        X_train, X_test = train_test_split(
            X,
            test_size=config.test_pct / 100.0,
            random_state=config.random_seed,
            shuffle=config.shuffle,
        )
        X_train = X_train.reset_index(drop=True)
        X_test = X_test.reset_index(drop=True)
        y_train = pd.Series(dtype=float)
        y_test = pd.Series(dtype=float)
        fitted = build_and_fit_preprocessor(X_train, X_test, apply_scaling=True)

        train_summary = SplitTargetSummary(count=int(len(X_train)), mean=0.0, median=0.0, std=0.0, min=0.0, max=0.0)
        test_summary = SplitTargetSummary(count=int(len(X_test)), mean=0.0, median=0.0, std=0.0, min=0.0, max=0.0)

        target_dist: list[SplitHistogramComparisonBin] = []
        num_feats = [c for c in base_features if pd.api.types.is_numeric_dtype(X_train[c])]
        if num_feats:
            f0 = num_feats[0]
            comb = pd.concat([X_train[f0].dropna(), X_test[f0].dropna()]).astype(float)
            if len(comb) >= 5:
                _, edges = np.histogram(comb.to_numpy(), bins=8)
                tr_c, _ = np.histogram(X_train[f0].dropna().astype(float).to_numpy(), bins=edges)
                te_c, _ = np.histogram(X_test[f0].dropna().astype(float).to_numpy(), bins=edges)
                target_dist = [
                    SplitHistogramComparisonBin(
                        bin_label=f"{edges[i]:.1f}–{edges[i + 1]:.1f}",
                        train_count=int(tr_c[i]),
                        test_count=int(te_c[i]),
                    )
                    for i in range(len(tr_c))
                ]
    else:
        if target_column not in df.columns:
            raise StudioError(
                f"Target column '{target_column}' was not found in the dataset.",
                code="target_not_found",
                status_code=422,
            )
        usable = df.dropna(subset=[target_column]).copy().reset_index(drop=True)
        if task_type == "regression":
            usable[target_column] = pd.to_numeric(usable[target_column], errors="coerce")
            usable = usable.dropna(subset=[target_column]).copy().reset_index(drop=True)
        dropped_target = total_before - int(len(usable))

        if len(usable) < 12:
            raise StudioError(
                f"Dataset has fewer than 12 rows with valid '{target_column}' target values.",
                code="insufficient_rows",
                status_code=422,
            )

        base_features = [c for c in usable.columns if c != target_column and c not in ignored]
        if not base_features:
            raise StudioError("At least one input feature column is required.", status_code=422)

        X = usable[base_features].copy()
        y = usable[target_column].astype(float).copy() if task_type == "regression" else usable[target_column].astype(str).copy()

        stratify_arg = None
        if task_type == "classification" and config.shuffle:
            vc = y.value_counts()
            if len(vc) >= 2 and int(vc.min()) >= 2:
                stratify_arg = y

        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=config.test_pct / 100.0,
            random_state=config.random_seed,
            shuffle=config.shuffle,
            stratify=stratify_arg,
        )
        X_train = X_train.reset_index(drop=True)
        X_test = X_test.reset_index(drop=True)
        y_train = y_train.reset_index(drop=True)
        y_test = y_test.reset_index(drop=True)

        fitted = build_and_fit_preprocessor(X_train, X_test, apply_scaling=False)

        if task_type == "regression":
            def _target_summary(s: pd.Series) -> SplitTargetSummary:
                return SplitTargetSummary(
                    count=int(len(s)),
                    mean=_safe_float(float(s.mean())),
                    median=_safe_float(float(s.median())),
                    std=_safe_float(float(s.std(ddof=1)) if len(s) > 1 else 0.0),
                    min=_safe_float(float(s.min())),
                    max=_safe_float(float(s.max())),
                )

            train_summary = _target_summary(y_train)
            test_summary = _target_summary(y_test)
            combined_y = pd.concat([y_train, y_test])
            _, edges = np.histogram(combined_y.to_numpy(), bins=10)
            train_counts, _ = np.histogram(y_train.to_numpy(), bins=edges)
            test_counts, _ = np.histogram(y_test.to_numpy(), bins=edges)
            target_dist = [
                SplitHistogramComparisonBin(
                    bin_label=(
                        f"${edges[i] / 1000:.0f}k–${edges[i + 1] / 1000:.0f}k"
                        if target_column == "price"
                        else f"{edges[i]:.1f}–{edges[i + 1]:.1f}"
                    ),
                    train_count=int(train_counts[i]),
                    test_count=int(test_counts[i]),
                )
                for i in range(len(train_counts))
            ]
        else:
            train_summary = SplitTargetSummary(count=int(len(y_train)), mean=0.0, median=0.0, std=0.0, min=0.0, max=float(y_train.nunique()))
            test_summary = SplitTargetSummary(count=int(len(y_test)), mean=0.0, median=0.0, std=0.0, min=0.0, max=float(y_test.nunique()))
            classes = sorted(set(y_train.unique()).union(set(y_test.unique())))
            tr_vc = y_train.value_counts()
            te_vc = y_test.value_counts()
            target_dist = [
                SplitHistogramComparisonBin(
                    bin_label=str(cls),
                    train_count=int(tr_vc.get(cls, 0)),
                    test_count=int(te_vc.get(cls, 0)),
                )
                for cls in classes
            ]

    # Primary categorical feature distribution Train vs Test
    loc_dist: list[SplitLocationDistribution] = []
    cat_col = (
        "location"
        if "location" in X_train.columns
        else next((c for c in X_train.columns if not pd.api.types.is_numeric_dtype(X_train[c])), None)
    )
    if cat_col is not None:
        all_locs = sorted(
            set(X_train[cat_col].dropna().astype(str)).union(
                set(X_test[cat_col].dropna().astype(str))
            )
        )[:15]
        train_vc = X_train[cat_col].dropna().astype(str).value_counts()
        test_vc = X_test[cat_col].dropna().astype(str).value_counts()
        for loc in all_locs:
            loc_dist.append(
                SplitLocationDistribution(
                    location=loc,
                    train_count=int(train_vc.get(loc, 0)),
                    test_count=int(test_vc.get(loc, 0)),
                )
            )

    return {
        "config": config,
        "task_type": task_type,
        "target_column": target_column,
        "total_rows_before_split": total_before,
        "dropped_missing_target_rows": dropped_target,
        "total_usable_rows": int(len(usable)),
        "base_features": base_features,
        "X_train": X_train,
        "X_test": X_test,
        "y_train": y_train,
        "y_test": y_test,
        "train_target_summary": train_summary,
        "test_target_summary": test_summary,
        "target_distribution": target_dist,
        "location_distribution": loc_dist,
        **fitted,
    }


def build_feature_catalog(
    active_features: list[DerivedFeatureName],
    available_columns: list[str] | None = None,
) -> list[DerivedFeatureCatalogItem]:
    active_set = set(active_features)
    avail_set = set(available_columns) if available_columns is not None else None
    items: list[DerivedFeatureCatalogItem] = []
    for name, spec in DERIVED_FEATURE_SPECS.items():
        if avail_set is not None and not all(col in avail_set for col in spec["source_columns"]):
            continue
        items.append(
            DerivedFeatureCatalogItem(
                name=name,
                label=spec["label"],
                kind=spec["kind"],
                formula=spec["formula"],
                description=spec["description"],
                source_columns=spec["source_columns"],
                guard_rule=spec["guard_rule"],
                is_active=name in active_set,
            )
        )
    return items


def preview_derived_feature(
    *,
    session_id: str,
    X_train: pd.DataFrame,
    y_train: pd.Series,
    feature_name: DerivedFeatureName,
    active_features: list[DerivedFeatureName],
) -> FeaturePreviewResponse:
    """Preview derived feature values & signal on X_train before applying it."""
    series, guarded_count = compute_derived_series(X_train, feature_name)
    catalog_item = next(c for c in build_feature_catalog(active_features) if c.name == feature_name)
    valid_count = int(series.notna().sum())

    numeric_summary: dict[str, float] | None = None
    corr_with_price: float | None = None
    category_counts: list[dict[str, Any]] | None = None

    if catalog_item.kind == "numeric":
        clean = series.dropna().astype(float)
        if len(clean) > 0:
            numeric_summary = {
                "mean": _safe_float(float(clean.mean()), 3),
                "median": _safe_float(float(clean.median()), 3),
                "std": _safe_float(float(clean.std(ddof=1)) if len(clean) > 1 else 0.0, 3),
                "min": _safe_float(float(clean.min()), 3),
                "max": _safe_float(float(clean.max()), 3),
            }
            valid_idx = series.notna() & y_train.notna()
            if int(valid_idx.sum()) > 2:
                corr_with_price = _safe_float(
                    float(series.loc[valid_idx].astype(float).corr(y_train.loc[valid_idx].astype(float))),
                    4,
                )
    else:
        temp = pd.DataFrame({"cat": series, "price": y_train}).dropna(subset=["cat"])
        category_counts = []
        for cat_val, grp in temp.groupby("cat"):
            category_counts.append(
                {
                    "category": str(cat_val),
                    "count": int(len(grp)),
                    "avg_price": _safe_float(float(grp["price"].mean())),
                }
            )
        category_counts.sort(key=lambda item: item["avg_price"], reverse=True)

    samples: list[FeaturePreviewSample] = []
    for i in range(min(10, len(X_train))):
        inputs = {
            col: _clean_json_val(X_train.iloc[i][col]) for col in catalog_item.source_columns
        }
        samples.append(
            FeaturePreviewSample(
                row_index=i + 1,
                inputs=inputs,
                derived_value=_clean_json_val(series.iloc[i]),
            )
        )

    return FeaturePreviewResponse(
        session_id=session_id,
        feature=catalog_item,
        valid_count=valid_count,
        guarded_count=guarded_count,
        total_train_rows=int(len(X_train)),
        numeric_summary=numeric_summary,
        correlation_with_price=corr_with_price,
        category_counts=category_counts,
        samples=samples,
    )

