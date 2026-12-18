"""Dataset profiling, anomaly diagnostics, and interactive preview query service."""

from __future__ import annotations

import math
from typing import Any, Literal

import numpy as np
import pandas as pd

from app.core.exceptions import StudioError
from app.schemas.profiling import (
    CategoricalSummary,
    CategoryFrequency,
    ColumnProfile,
    DatasetPreviewResponse,
    DatasetPreviewRow,
    DatasetProfileResponse,
    HistogramBin,
    MissingValueStat,
    NumericalSummary,
    RowQualityFlags,
)
from app.services.dataset_generator import (
    CANONICAL_LOCATIONS,
    SYNTHETIC_DISCLAIMER,
    TARGET_COLUMN,
)

COLUMN_DESCRIPTIONS: dict[str, str] = {
    "area_sqm": "Interior floor area of the property measured in square metres.",
    "bedrooms": "Number of bedrooms in the residence.",
    "bathrooms": "Number of bathrooms in the residence.",
    "property_age": "Age of the building in years since construction.",
    "location": "Neighbourhood zone classification (categorical feature).",
    "distance_to_city_centre": "Distance from the property to the city centre in kilometres.",
    "price": "Synthetic residential property sale price in USD (regression target).",
}

# Reasonable physical/domain bounds used strictly for diagnostic flagging in Phase 1
DOMAIN_BOUNDS: dict[str, tuple[float, float]] = {
    "area_sqm": (15.0, 500.0),
    "bedrooms": (1.0, 8.0),
    "bathrooms": (1.0, 8.0),
    "property_age": (0.0, 120.0),
    "distance_to_city_centre": (0.0, 80.0),
    "price": (25_000.0, 2_000_000.0),
}


def compute_row_quality_masks(df: pd.DataFrame) -> dict[str, pd.Series]:
    """Return boolean masks identifying missing, duplicate, anomalous, and inconsistent rows."""
    has_missing = df.isna().any(axis=1)
    is_duplicate = df.duplicated(keep="first")

    is_anomaly = pd.Series(False, index=df.index)
    for col, (low, high) in DOMAIN_BOUNDS.items():
        if col in df.columns and pd.api.types.is_numeric_dtype(df[col]):
            series = df[col]
            col_anom = series.notna() & ((series < low) | (series > high))
            is_anomaly = is_anomaly | col_anom

    has_inconsistent_label = pd.Series(False, index=df.index)
    if "location" in df.columns:
        loc = df["location"]
        has_inconsistent_label = loc.notna() & (~loc.isin(CANONICAL_LOCATIONS))
    else:
        for col in df.columns:
            if pd.api.types.is_numeric_dtype(df[col]):
                continue
            s = df[col]
            non_null = s.dropna().astype(str)
            if len(non_null) == 0 or non_null.nunique() > 50:
                continue
            norm = non_null.map(lambda v: " ".join(v.strip().split()).lower())
            # Pick the most frequent raw spelling per normalized key as canonical
            canonical_by_key = (
                pd.DataFrame({"raw": non_null, "key": norm})
                .groupby("key")["raw"]
                .agg(lambda grp: grp.value_counts().index[0])
                .to_dict()
            )
            bad_mask = non_null.index[
                [
                    raw != canonical_by_key[key] or raw != " ".join(raw.strip().split())
                    for raw, key in zip(non_null.tolist(), norm.tolist())
                ]
            ]
            if len(bad_mask) > 0:
                has_inconsistent_label.loc[bad_mask] = True

    return {
        "has_missing": has_missing,
        "is_duplicate": is_duplicate,
        "is_anomaly": is_anomaly,
        "has_inconsistent_label": has_inconsistent_label,
    }


def _format_bin_edge(value: float, col_name: str) -> str:
    if col_name == "price":
        if abs(value) >= 1_000_000:
            return f"${value / 1_000_000:.2f}M"
        return f"${value / 1_000:.0f}k"
    if abs(value) >= 100:
        return f"{value:.0f}"
    return f"{value:.1f}"


def _build_numerical_summary(series: pd.Series, col_name: str) -> NumericalSummary:
    clean = series.dropna().astype(float)
    count = int(len(clean))
    if count == 0:
        return NumericalSummary(
            count=0,
            mean=0.0,
            std=0.0,
            min=0.0,
            q25=0.0,
            median=0.0,
            q75=0.0,
            max=0.0,
            iqr=0.0,
            skewness=0.0,
            outlier_count_iqr=0,
            negative_count=0,
            histogram=[],
        )

    q25 = float(clean.quantile(0.25))
    median = float(clean.quantile(0.50))
    q75 = float(clean.quantile(0.75))
    iqr = q75 - q25
    lower_fence = q25 - 1.5 * iqr
    upper_fence = q75 + 1.5 * iqr
    outlier_count = int(((clean < lower_fence) | (clean > upper_fence)).sum())
    negative_count = int((clean < 0).sum())

    skew_raw = float(clean.skew()) if count > 2 else 0.0
    skewness = 0.0 if (math.isnan(skew_raw) or math.isinf(skew_raw)) else round(skew_raw, 3)

    # Build histogram bins (clip extreme range slightly only if needed? No, show true data!)
    unique_count = int(clean.nunique())
    n_bins = min(12, max(5, unique_count))
    counts, edges = np.histogram(clean.to_numpy(), bins=n_bins)
    histogram = [
        HistogramBin(
            bin_label=f"{_format_bin_edge(float(edges[i]), col_name)}–{_format_bin_edge(float(edges[i + 1]), col_name)}",
            bin_start=round(float(edges[i]), 2),
            bin_end=round(float(edges[i + 1]), 2),
            count=int(counts[i]),
        )
        for i in range(len(counts))
    ]

    return NumericalSummary(
        count=count,
        mean=round(float(clean.mean()), 2),
        std=round(float(clean.std(ddof=1)) if count > 1 else 0.0, 2),
        min=round(float(clean.min()), 2),
        q25=round(q25, 2),
        median=round(median, 2),
        q75=round(q75, 2),
        max=round(float(clean.max()), 2),
        iqr=round(iqr, 2),
        skewness=skewness,
        outlier_count_iqr=outlier_count,
        negative_count=negative_count,
        histogram=histogram,
    )


def _build_categorical_summary(series: pd.Series, col_name: str) -> CategoricalSummary:
    clean = series.dropna().astype(str)
    count = int(len(clean))
    value_counts = clean.value_counts()

    canonical_set = set(CANONICAL_LOCATIONS) if col_name == "location" else set()
    frequencies: list[CategoryFrequency] = []
    inconsistent_count = 0

    for val, freq in value_counts.items():
        val_str = str(val)
        freq_int = int(freq)
        is_canonical = val_str in canonical_set if canonical_set else True
        if not is_canonical:
            inconsistent_count += freq_int
        frequencies.append(
            CategoryFrequency(
                value=val_str,
                count=freq_int,
                pct=round((freq_int / count) * 100.0, 2) if count else 0.0,
                is_canonical=is_canonical,
            )
        )

    top_value = frequencies[0].value if frequencies else None
    top_freq = frequencies[0].count if frequencies else 0

    return CategoricalSummary(
        count=count,
        unique_count=int(clean.nunique()),
        top_value=top_value,
        top_freq=top_freq,
        canonical_categories=list(CANONICAL_LOCATIONS) if col_name == "location" else [],
        inconsistent_count=inconsistent_count,
        frequencies=frequencies,
    )


def profile_dataset(
    *,
    session_id: str,
    stage: str,
    df: pd.DataFrame,
    random_seed: int,
    target_column: str | None = TARGET_COLUMN,
    ignored_columns: list[str] | None = None,
    is_synthetic: bool = True,
    disclaimer: str = SYNTHETIC_DISCLAIMER,
) -> DatasetProfileResponse:
    """Compute comprehensive backend-verified profiling statistics for the dataset."""
    total_rows = int(len(df))
    total_columns = int(len(df.columns))
    total_cells = total_rows * total_columns

    masks = compute_row_quality_masks(df)
    missing_cells = int(df.isna().sum().sum())
    missing_cell_pct = round((missing_cells / total_cells) * 100.0, 2) if total_cells else 0.0
    memory_kb = round(float(df.memory_usage(deep=True).sum()) / 1024.0, 2)

    missing_by_column: list[MissingValueStat] = []
    columns: list[ColumnProfile] = []
    numeric_column_count = 0
    categorical_column_count = 0

    for col in df.columns:
        col_name = str(col)
        series = df[col_name]
        missing_count = int(series.isna().sum())
        non_null_count = total_rows - missing_count
        missing_pct = round((missing_count / total_rows) * 100.0, 2) if total_rows else 0.0
        unique_count = int(series.nunique(dropna=True))

        missing_by_column.append(
            MissingValueStat(
                column=col_name,
                missing_count=missing_count,
                missing_pct=missing_pct,
                non_null_count=non_null_count,
            )
        )

        is_numeric = pd.api.types.is_numeric_dtype(series)
        inferred_kind: Literal["numeric", "categorical"] = "numeric" if is_numeric else "categorical"
        if is_numeric:
            numeric_column_count += 1
        else:
            categorical_column_count += 1

        # Sample up to 5 distinct non-null values
        samples_raw = series.dropna().unique()[:5]
        sample_values = [
            round(float(v), 2) if isinstance(v, (np.floating, float)) else (int(v) if isinstance(v, (np.integer,)) else str(v))
            for v in samples_raw
        ]

        quality_notes: list[str] = []
        numerical_summary: NumericalSummary | None = None
        categorical_summary: CategoricalSummary | None = None

        if missing_count > 0:
            quality_notes.append(f"{missing_count} missing value(s) ({missing_pct}%).")

        if is_numeric:
            numerical_summary = _build_numerical_summary(series, col_name)
            if numerical_summary.negative_count > 0:
                quality_notes.append(
                    f"{numerical_summary.negative_count} negative value(s) detected (domain anomaly)."
                )
            if col_name in DOMAIN_BOUNDS:
                low, high = DOMAIN_BOUNDS[col_name]
                out_of_bounds = int((series.notna() & ((series < low) | (series > high))).sum())
                if out_of_bounds > 0:
                    quality_notes.append(
                        f"{out_of_bounds} value(s) fall outside expected range [{low:g}, {high:g}]."
                    )
            if numerical_summary.outlier_count_iqr > 0:
                quality_notes.append(
                    f"{numerical_summary.outlier_count_iqr} IQR outlier(s) beyond 1.5×IQR fences."
                )
        else:
            categorical_summary = _build_categorical_summary(series, col_name)
            if categorical_summary.inconsistent_count > 0:
                non_canon_variants = sum(1 for f in categorical_summary.frequencies if not f.is_canonical)
                quality_notes.append(
                    f"{categorical_summary.inconsistent_count} row(s) use {non_canon_variants} inconsistent casing/spacing variant(s)."
                )

        role = (
            "target"
            if target_column is not None and col_name == target_column
            else ("ignored" if ignored_columns and col_name in ignored_columns else "feature")
        )
        columns.append(
            ColumnProfile(
                name=col_name,
                role=role,
                dtype=str(series.dtype),
                inferred_kind=inferred_kind,
                description=COLUMN_DESCRIPTIONS.get(col_name, "Dataset column."),
                non_null_count=non_null_count,
                missing_count=missing_count,
                missing_pct=missing_pct,
                unique_count=unique_count,
                sample_values=sample_values,
                quality_notes=quality_notes,
                numerical_summary=numerical_summary,
                categorical_summary=categorical_summary,
            )
        )

    return DatasetProfileResponse(
        session_id=session_id,
        dataset_stage=stage,
        is_synthetic=is_synthetic,
        disclaimer=disclaimer,
        random_seed=random_seed,
        total_rows=total_rows,
        total_columns=total_columns,
        numeric_column_count=numeric_column_count,
        categorical_column_count=categorical_column_count,
        missing_cells=missing_cells,
        missing_cell_pct=missing_cell_pct,
        rows_with_missing=int(masks["has_missing"].sum()),
        duplicate_rows=int(masks["is_duplicate"].sum()),
        anomaly_rows=int(masks["is_anomaly"].sum()),
        inconsistent_label_rows=int(masks["has_inconsistent_label"].sum()),
        memory_kb=memory_kb,
        missing_by_column=missing_by_column,
        columns=columns,
    )


def query_dataset_preview(
    *,
    session_id: str,
    stage: str,
    df: pd.DataFrame,
    random_seed: int,
    page: int = 1,
    page_size: int = 15,
    sort_by: str | None = None,
    sort_dir: Literal["asc", "desc"] = "asc",
    search: str = "",
    quality_filter: Literal["all", "missing", "duplicates", "anomalies", "inconsistent_labels"] = "all",
) -> DatasetPreviewResponse:
    """Return a paginated, sorted, filtered slice of the dataset with row quality flags."""
    if sort_by is not None and sort_by not in df.columns:
        raise StudioError(
            f"Cannot sort by unknown column '{sort_by}'.",
            code="invalid_sort_column",
            status_code=422,
            details={"sort_by": sort_by, "available_columns": list(df.columns)},
        )

    masks = compute_row_quality_masks(df)
    working = df.copy()
    working["__orig_idx__"] = np.arange(1, len(df) + 1)
    working["__has_missing__"] = masks["has_missing"].to_numpy()
    working["__is_duplicate__"] = masks["is_duplicate"].to_numpy()
    working["__is_anomaly__"] = masks["is_anomaly"].to_numpy()
    working["__has_inconsistent__"] = masks["has_inconsistent_label"].to_numpy()

    # Apply quality filter
    if quality_filter == "missing":
        working = working[working["__has_missing__"]]
    elif quality_filter == "duplicates":
        working = working[working["__is_duplicate__"]]
    elif quality_filter == "anomalies":
        working = working[working["__is_anomaly__"]]
    elif quality_filter == "inconsistent_labels":
        working = working[working["__has_inconsistent__"]]

    # Apply global case-insensitive search across all data columns
    cleaned_search = search.strip().lower()
    if cleaned_search:
        data_cols = list(df.columns)
        str_match = pd.Series(False, index=working.index)
        for col in data_cols:
            str_match = str_match | working[col].astype(str).str.lower().str.contains(
                cleaned_search, regex=False, na=False
            )
        working = working[str_match]

    # Apply sorting (keep NaNs at the end)
    if sort_by is not None:
        working = working.sort_values(
            by=sort_by,
            ascending=(sort_dir == "asc"),
            na_position="last",
            kind="mergesort",
        )

    filtered_rows = int(len(working))
    total_pages = max(1, math.ceil(filtered_rows / page_size))
    safe_page = min(max(1, page), total_pages)
    start = (safe_page - 1) * page_size
    end = start + page_size
    page_slice = working.iloc[start:end]

    data_columns = list(df.columns)
    rows: list[DatasetPreviewRow] = []
    for _, record in page_slice.iterrows():
        values: dict[str, Any] = {}
        for col in data_columns:
            raw_val = record[col]
            if pd.isna(raw_val):
                values[col] = None
            elif isinstance(raw_val, (np.floating, float)):
                values[col] = round(float(raw_val), 2)
            elif isinstance(raw_val, (np.integer, int)):
                values[col] = int(raw_val)
            else:
                values[col] = str(raw_val)

        rows.append(
            DatasetPreviewRow(
                row_index=int(record["__orig_idx__"]),
                values=values,
                flags=RowQualityFlags(
                    has_missing=bool(record["__has_missing__"]),
                    is_duplicate=bool(record["__is_duplicate__"]),
                    is_anomaly=bool(record["__is_anomaly__"]),
                    has_inconsistent_label=bool(record["__has_inconsistent__"]),
                ),
            )
        )

    return DatasetPreviewResponse(
        session_id=session_id,
        dataset_stage=stage,
        is_synthetic=True,
        disclaimer=SYNTHETIC_DISCLAIMER,
        random_seed=random_seed,
        total_rows=int(len(df)),
        filtered_rows=filtered_rows,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
        quality_filter=quality_filter,
        columns=data_columns,
        rows=rows,
    )

