"""Data cleaning operations, IQR outlier inspection, and undo history service."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from uuid import uuid4

import numpy as np
import pandas as pd

from app.core.exceptions import StudioError
from app.schemas.cleaning_eda import (
    CleaningHistoryEntry,
    CleaningOperationRequest,
    OutlierInspectionResponse,
    OutlierRowSample,
)
from app.services.data_profiling import DOMAIN_BOUNDS
from app.services.dataset_generator import CANONICAL_LOCATIONS

NON_NEGATIVE_COLUMNS = {
    "area_sqm",
    "bedrooms",
    "bathrooms",
    "property_age",
    "distance_to_city_centre",
    "price",
}

INTEGER_LIKE_COLUMNS = {"bedrooms", "bathrooms", "property_age"}

_CANONICAL_LOOKUP: dict[str, str] = {
    re.sub(r"[^a-z]", "", loc.lower()): loc for loc in CANONICAL_LOCATIONS
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_location_value(val: object) -> object:
    if pd.isna(val):
        return np.nan
    text = str(val).strip()
    key = re.sub(r"[^a-z]", "", text.lower())
    return _CANONICAL_LOOKUP.get(key, text.title())


def _require_column(df: pd.DataFrame, column: str | None) -> str:
    if not column or column not in df.columns:
        raise StudioError(
            f"Column '{column}' does not exist in the current dataset.",
            code="invalid_column",
            status_code=422,
            details={"column": column, "available_columns": list(df.columns)},
        )
    return column


def _require_numeric_column(df: pd.DataFrame, column: str) -> str:
    col = _require_column(df, column)
    if not pd.api.types.is_numeric_dtype(df[col]):
        raise StudioError(
            f"Column '{col}' is not numeric and cannot be used for this operation.",
            code="non_numeric_column",
            status_code=422,
            details={"column": col, "dtype": str(df[col].dtype)},
        )
    return col


def inspect_iqr_outliers(
    *,
    session_id: str,
    df: pd.DataFrame,
    column: str,
    iqr_multiplier: float = 1.5,
) -> OutlierInspectionResponse:
    """Detect and return IQR-based outliers for a numerical column."""
    col = _require_numeric_column(df, column)
    series = df[col]
    valid = series.dropna().astype(float)

    if len(valid) == 0:
        return OutlierInspectionResponse(
            session_id=session_id,
            column=col,
            iqr_multiplier=iqr_multiplier,
            q1=0.0,
            q3=0.0,
            iqr=0.0,
            lower_fence=0.0,
            upper_fence=0.0,
            outlier_count=0,
            outlier_pct=0.0,
            outliers=[],
        )

    q1 = float(valid.quantile(0.25))
    q3 = float(valid.quantile(0.75))
    iqr = q3 - q1
    lower_fence = q1 - iqr_multiplier * iqr
    upper_fence = q3 + iqr_multiplier * iqr

    # For physically non-negative columns, any negative value is always an outlier
    effective_lower = max(0.0, lower_fence) if col in NON_NEGATIVE_COLUMNS else lower_fence

    low_mask = series.notna() & (series < effective_lower)
    high_mask = series.notna() & (series > upper_fence)
    outlier_mask = low_mask | high_mask

    outlier_df = df[outlier_mask]
    samples: list[OutlierRowSample] = []
    for idx, row in outlier_df.head(50).iterrows():
        val = float(row[col])
        reason = "below_lower_fence" if val < effective_lower else "above_upper_fence"
        clean_record = {
            c: (None if pd.isna(row[c]) else (round(float(row[c]), 2) if isinstance(row[c], (np.floating, float)) else (int(row[c]) if isinstance(row[c], (np.integer, int)) else str(row[c]))))
            for c in df.columns
        }
        samples.append(
            OutlierRowSample(
                row_index=int(idx) + 1 if isinstance(idx, (int, np.integer)) else 0,
                value=round(val, 2),
                reason=reason,
                record=clean_record,
            )
        )

    outlier_count = int(outlier_mask.sum())
    return OutlierInspectionResponse(
        session_id=session_id,
        column=col,
        iqr_multiplier=iqr_multiplier,
        q1=round(q1, 2),
        q3=round(q3, 2),
        iqr=round(iqr, 2),
        lower_fence=round(effective_lower, 2),
        upper_fence=round(upper_fence, 2),
        outlier_count=outlier_count,
        outlier_pct=round((outlier_count / len(valid)) * 100.0, 2),
        outliers=samples,
    )


def apply_cleaning_operation(
    df: pd.DataFrame,
    req: CleaningOperationRequest,
) -> tuple[pd.DataFrame, CleaningHistoryEntry]:
    """Execute a real Pandas cleaning operation on a copy of df and return (new_df, entry)."""
    working = df.copy()
    rows_before = int(len(working))
    missing_before = int(working.isna().sum().sum())
    affected = 0
    summary = ""
    why_it_matters = ""

    op = req.operation

    if op == "remove_missing_rows":
        if req.column:
            col = _require_column(working, req.column)
            working = working.dropna(subset=[col]).reset_index(drop=True)
            affected = rows_before - len(working)
            summary = f"Removed {affected} row(s) with missing values in '{col}'."
        else:
            working = working.dropna().reset_index(drop=True)
            affected = rows_before - len(working)
            summary = f"Removed {affected} row(s) containing any missing values."
        why_it_matters = (
            "Dropping incomplete target rows prevents undefined training labels, though dropping "
            "too many feature rows can shrink sample size."
        )

    elif op == "impute_mean":
        target_cols = (
            [_require_numeric_column(working, req.column)]
            if req.column
            else [c for c in working.columns if pd.api.types.is_numeric_dtype(working[c])]
        )
        for col in target_cols:
            null_count = int(working[col].isna().sum())
            if null_count > 0:
                mean_val = round(float(working[col].mean()), 2)
                working[col] = working[col].fillna(mean_val)
                affected += null_count
        scope = f"'{req.column}'" if req.column else "all numeric columns"
        summary = f"Imputed {affected} missing cell(s) in {scope} using column mean."
        why_it_matters = (
            "Mean imputation preserves sample size, though it can be pulled by extreme outliers "
            "and slightly reduce variance."
        )

    elif op == "impute_median":
        target_cols = (
            [_require_numeric_column(working, req.column)]
            if req.column
            else [c for c in working.columns if pd.api.types.is_numeric_dtype(working[c])]
        )
        for col in target_cols:
            null_count = int(working[col].isna().sum())
            if null_count > 0:
                med_val = round(float(working[col].median()), 2)
                working[col] = working[col].fillna(med_val)
                affected += null_count
        scope = f"'{req.column}'" if req.column else "all numeric columns"
        summary = f"Imputed {affected} missing cell(s) in {scope} using column median."
        why_it_matters = (
            "Median imputation is robust to skewed distributions and extreme outliers, making it "
            "safer than mean imputation for housing features."
        )

    elif op == "impute_mode":
        target_cols = [_require_column(working, req.column)] if req.column else list(working.columns)
        for col in target_cols:
            null_count = int(working[col].isna().sum())
            if null_count > 0:
                modes = working[col].mode(dropna=True)
                if len(modes) > 0:
                    working[col] = working[col].fillna(modes.iloc[0])
                    affected += null_count
        scope = f"'{req.column}'" if req.column else "all columns"
        summary = f"Imputed {affected} missing cell(s) in {scope} using most frequent value (mode)."
        why_it_matters = (
            "Mode imputation is ideal for categorical features like 'location' or discrete counts "
            "like bedrooms and bathrooms."
        )

    elif op == "remove_duplicates":
        working = working.drop_duplicates(keep="first").reset_index(drop=True)
        affected = rows_before - len(working)
        summary = f"Removed {affected} exact duplicate row(s)."
        why_it_matters = (
            "Duplicate records bias model splits and can leak identical observations across train "
            "and test sets, inflating evaluation scores."
        )

    elif op == "remove_domain_anomalies":
        anomaly_mask = pd.Series(False, index=working.index)
        for col, (low, high) in DOMAIN_BOUNDS.items():
            if col in working.columns and pd.api.types.is_numeric_dtype(working[col]):
                s = working[col]
                anomaly_mask = anomaly_mask | (s.notna() & ((s < low) | (s > high)))
        affected = int(anomaly_mask.sum())
        working = working[~anomaly_mask].reset_index(drop=True)
        summary = (
            f"Removed {affected} impossible domain anomaly row(s) outside valid physical bounds."
        )
        why_it_matters = (
            "Removing impossible data-entry errors (negative area/age, extreme distance or prices) "
            "prevents distorted tree splits while preserving legitimate tail observations like rural homes."
        )

    elif op == "handle_outliers":
        target_cols = (
            [_require_numeric_column(working, req.column)]
            if req.column
            else [c for c in working.columns if pd.api.types.is_numeric_dtype(working[c])]
        )
        combined_remove_mask = pd.Series(False, index=working.index)
        col_bounds: list[tuple[str, float, float]] = []

        for col in target_cols:
            valid = working[col].dropna().astype(float)
            if len(valid) == 0:
                continue
            q1 = float(valid.quantile(0.25))
            q3 = float(valid.quantile(0.75))
            iqr = q3 - q1
            lower = q1 - req.iqr_multiplier * iqr
            upper = q3 + req.iqr_multiplier * iqr
            if col in NON_NEGATIVE_COLUMNS:
                lower = max(0.0, lower)
            col_bounds.append((col, lower, upper))
            mask = working[col].notna() & ((working[col] < lower) | (working[col] > upper))
            if req.outlier_strategy == "remove":
                combined_remove_mask = combined_remove_mask | mask
            else:
                affected += int(mask.sum())
                working.loc[working[col].notna(), col] = working.loc[working[col].notna(), col].clip(
                    lower=lower, upper=upper
                )

        scope = f"'{req.column}'" if req.column else "all numeric columns"
        if req.outlier_strategy == "remove":
            affected = int(combined_remove_mask.sum())
            working = working[~combined_remove_mask].reset_index(drop=True)
            summary = f"Removed {affected} IQR outlier row(s) across {scope} (k={req.iqr_multiplier})."
        else:
            if req.column and len(col_bounds) == 1:
                _, low, high = col_bounds[0]
                summary = (
                    f"Capped {affected} IQR outlier value(s) in '{req.column}' to "
                    f"[{low:.1f}, {high:.1f}] (k={req.iqr_multiplier})."
                )
            else:
                summary = (
                    f"Capped {affected} IQR outlier value(s) across {scope} (k={req.iqr_multiplier})."
                )
        why_it_matters = (
            "Decision trees split by minimizing squared error (MSE); extreme price or area "
            "anomalies can distort split thresholds and leaf predictions."
        )

    elif op == "standardize_categories":
        if req.column:
            target_cols = [_require_column(working, req.column)]
        elif "location" in working.columns:
            target_cols = ["location"]
        else:
            target_cols = [c for c in working.columns if not pd.api.types.is_numeric_dtype(working[c])]

        for col in target_cols:
            before_series = working[col].astype("object")
            if col == "location":
                normalized = before_series.map(_normalize_location_value)
            else:
                normalized = before_series.map(
                    lambda v: np.nan
                    if pd.isna(v)
                    else " ".join(str(v).strip().split()).title()
                )
            changed_mask = before_series.notna() & (before_series.astype(str) != normalized.astype(str))
            affected += int(changed_mask.sum())
            working[col] = normalized
        scope = f"'{target_cols[0]}'" if len(target_cols) == 1 else f"{len(target_cols)} categorical column(s)"
        summary = f"Standardised {affected} inconsistent categorical label(s) in {scope}."
        why_it_matters = (
            "Inconsistent casing or spacing creates spurious one-hot columns, fragmenting "
            "training samples across duplicate categories."
        )

    elif op == "fix_dtypes":
        for col in working.columns:
            if not pd.api.types.is_numeric_dtype(working[col]):
                before_vals = working[col].copy()
                working[col] = working[col].map(
                    lambda v: np.nan if pd.isna(v) else str(v).strip()
                )
                changed = int((before_vals.notna() & (before_vals.astype(str) != working[col].astype(str))).sum())
                affected += changed
            elif col in INTEGER_LIKE_COLUMNS:
                numeric_series = pd.to_numeric(working[col], errors="coerce").round()
                if numeric_series.isna().any():
                    working[col] = numeric_series.astype("Int64")
                else:
                    working[col] = numeric_series.astype("int64")
                affected += 1
            else:
                working[col] = pd.to_numeric(working[col], errors="coerce").astype("float64")
                affected += 1
        summary = "Validated and corrected numerical/integer/string column data types."
        why_it_matters = (
            "Consistent numeric and discrete integer types prevent silent string coercion bugs "
            "during feature engineering and Scikit-learn pipeline fitting."
        )

    else:
        raise StudioError(f"Unsupported cleaning operation '{op}'.", status_code=422)

    entry = CleaningHistoryEntry(
        id=uuid4().hex[:8],
        timestamp=_utc_now(),
        operation=op,
        column=req.column,
        rows_before=rows_before,
        rows_after=int(len(working)),
        missing_before=missing_before,
        missing_after=int(working.isna().sum().sum()),
        affected_count=affected,
        summary=summary,
        why_it_matters=why_it_matters,
    )
    return working, entry
