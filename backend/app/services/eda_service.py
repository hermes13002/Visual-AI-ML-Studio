"""Exploratory Data Analysis (EDA) and interactive statistical analysis service."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from app.core.exceptions import StudioError
from app.schemas.cleaning_eda import (
    AnalysisBuilderRequest,
    AnalysisBuilderResponse,
    BarChartPoint,
    BedroomFrequencyPoint,
    BoxPlotStat,
    CorrelationMatrixData,
    CorrelationPair,
    CorrelationResult,
    DescriptiveStats,
    EdaOverviewResponse,
    InsightCard,
    LocationPriceStat,
    ScatterPoint,
)
from app.schemas.profiling import HistogramBin


def _safe_float(val: float, digits: int = 2) -> float:
    if math.isnan(val) or math.isinf(val):
        return 0.0
    return round(float(val), digits)


def _format_edge(val: float, col: str) -> str:
    if col == "price":
        if abs(val) >= 1_000_000:
            return f"${val / 1_000_000:.2f}M"
        return f"${val / 1_000:.0f}k"
    if abs(val) >= 100:
        return f"{val:.0f}"
    return f"{val:.1f}"


def _build_histogram(series: pd.Series, col_name: str, bins: int = 12) -> list[HistogramBin]:
    clean = series.dropna().astype(float)
    if len(clean) == 0:
        return []
    n_bins = min(bins, max(5, int(clean.nunique())))
    counts, edges = np.histogram(clean.to_numpy(), bins=n_bins)
    return [
        HistogramBin(
            bin_label=f"{_format_edge(float(edges[i]), col_name)}–{_format_edge(float(edges[i + 1]), col_name)}",
            bin_start=round(float(edges[i]), 2),
            bin_end=round(float(edges[i + 1]), 2),
            count=int(counts[i]),
        )
        for i in range(len(counts))
    ]


def compute_eda_overview(
    *,
    session_id: str,
    stage: str,
    df: pd.DataFrame,
    target_column: str | None = "price",
) -> EdaOverviewResponse:
    """Generate all standard Phase 3 EDA visualisations dynamically from the current working dataset."""
    num_cols = [c for c in df.columns if pd.api.types.is_numeric_dtype(df[c])]
    cat_cols = [c for c in df.columns if c not in num_cols]

    primary_num = (
        "price"
        if "price" in num_cols
        else (target_column if target_column in num_cols else (num_cols[0] if num_cols else None))
    )
    secondary_num = (
        "area_sqm"
        if "area_sqm" in num_cols
        else next((c for c in num_cols if c != primary_num), primary_num)
    )
    primary_cat = (
        "location"
        if "location" in cat_cols
        else (cat_cols[0] if cat_cols else None)
    )

    price_hist = _build_histogram(df[primary_num], primary_num, bins=12) if primary_num else []
    area_hist = _build_histogram(df[secondary_num], secondary_num, bins=12) if secondary_num else []

    # Bedroom / category frequency + average primary numeric metric
    bedroom_freq: list[BedroomFrequencyPoint] = []
    if "bedrooms" in df.columns:
        valid_bed = df.dropna(subset=["bedrooms"]).copy()
        valid_bed["__bed__"] = valid_bed["bedrooms"].astype(float).round().astype(int)
        for bed_val, grp in valid_bed.groupby("__bed__", sort=True):
            avg_p = _safe_float(float(grp["price"].dropna().mean())) if "price" in grp.columns and grp["price"].notna().any() else 0.0
            bedroom_freq.append(
                BedroomFrequencyPoint(
                    bedrooms=f"{bed_val} BR",
                    count=int(len(grp)),
                    avg_price=avg_p,
                )
            )
    elif primary_cat is not None:
        valid_cat = df.dropna(subset=[primary_cat])
        for cat_val, grp in valid_cat.groupby(primary_cat):
            avg_v = (
                _safe_float(float(grp[primary_num].dropna().mean()))
                if primary_num and grp[primary_num].notna().any()
                else 0.0
            )
            bedroom_freq.append(
                BedroomFrequencyPoint(
                    bedrooms=str(cat_val),
                    count=int(len(grp)),
                    avg_price=avg_v,
                )
            )

    # Scatter: secondary_num vs primary_num
    scatter_points: list[ScatterPoint] = []
    area_price_corr = 0.0
    if secondary_num and primary_num and secondary_num != primary_num:
        valid_ap = df.dropna(subset=[secondary_num, primary_num])
        if len(valid_ap) > 2:
            area_price_corr = _safe_float(
                float(valid_ap[secondary_num].astype(float).corr(valid_ap[primary_num].astype(float))),
                4,
            )
        sample_ap = valid_ap if len(valid_ap) <= 1000 else valid_ap.iloc[:1000]
        for _, row in sample_ap.iterrows():
            lbl = None if (primary_cat is None or pd.isna(row[primary_cat])) else str(row[primary_cat])
            scatter_points.append(
                ScatterPoint(
                    x=round(float(row[secondary_num]), 2),
                    y=round(float(row[primary_num]), 2),
                    label=lbl,
                )
            )

    # Numerical correlation heatmap
    num_df = df[num_cols].astype(float) if num_cols else pd.DataFrame()
    corr_df = num_df.corr().fillna(0.0) if len(num_cols) > 0 else pd.DataFrame()
    matrix = [[_safe_float(float(corr_df.iloc[i, j]), 3) for j in range(len(num_cols))] for i in range(len(num_cols))]

    top_target_corrs: list[CorrelationPair] = []
    if primary_num and primary_num in num_cols:
        for col in num_cols:
            if col == primary_num:
                continue
            top_target_corrs.append(
                CorrelationPair(
                    feature_a=col,
                    feature_b=primary_num,
                    correlation=_safe_float(float(corr_df.at[col, primary_num]), 3),
                )
            )
        top_target_corrs.sort(key=lambda item: abs(item.correlation), reverse=True)

    # Primary numeric metric by primary categorical column
    price_by_loc: list[LocationPriceStat] = []
    if primary_cat and primary_num:
        valid_loc = df.dropna(subset=[primary_cat, primary_num])
        for loc_val, grp in valid_loc.groupby(primary_cat):
            vals = grp[primary_num].astype(float)
            price_by_loc.append(
                LocationPriceStat(
                    location=str(loc_val),
                    count=int(len(vals)),
                    mean_price=_safe_float(float(vals.mean())),
                    median_price=_safe_float(float(vals.median())),
                    min_price=_safe_float(float(vals.min())),
                    q25_price=_safe_float(float(vals.quantile(0.25))),
                    q75_price=_safe_float(float(vals.quantile(0.75))),
                    max_price=_safe_float(float(vals.max())),
                )
            )
        price_by_loc.sort(key=lambda x: x.median_price, reverse=True)

    # Numerical box plots
    box_plots: list[BoxPlotStat] = []
    for col in num_cols:
        clean = df[col].dropna().astype(float)
        if len(clean) == 0:
            continue
        q25 = float(clean.quantile(0.25))
        med = float(clean.quantile(0.50))
        q75 = float(clean.quantile(0.75))
        iqr = q75 - q25
        low_fence = q25 - 1.5 * iqr
        high_fence = q75 + 1.5 * iqr
        within = clean[(clean >= low_fence) & (clean <= high_fence)]
        w_low = float(within.min()) if len(within) else float(clean.min())
        w_high = float(within.max()) if len(within) else float(clean.max())
        outliers = int(((clean < low_fence) | (clean > high_fence)).sum())

        box_plots.append(
            BoxPlotStat(
                column=col,
                count=int(len(clean)),
                min=_safe_float(float(clean.min())),
                whisker_low=_safe_float(w_low),
                q25=_safe_float(q25),
                median=_safe_float(med),
                q75=_safe_float(q75),
                whisker_high=_safe_float(w_high),
                max=_safe_float(float(clean.max())),
                mean=_safe_float(float(clean.mean())),
                iqr=_safe_float(iqr),
                outlier_count=outliers,
            )
        )

    # Dynamic educational insight derived from actual data
    strongest = top_target_corrs[0] if top_target_corrs else None
    top_loc = price_by_loc[0] if price_by_loc else None
    bottom_loc = price_by_loc[-1] if len(price_by_loc) > 1 else None

    what_happened = (
        f"Analysed {len(df)} {stage} records: '{strongest.feature_a}' has the strongest linear "
        f"correlation with price (r = {strongest.correlation:+.3f})."
        if strongest
        else f"Analysed {len(df)} {stage} records across {len(num_cols)} numerical features."
    )
    why_it_matters = (
        f"Location creates a clear price hierarchy ({top_loc.location} median "
        f"${top_loc.median_price:,.0f} vs {bottom_loc.location} median ${bottom_loc.median_price:,.0f}), "
        "which a Decision Tree can partition cleanly once one-hot encoded."
        if top_loc and bottom_loc
        else "Understanding feature spread and relationships reveals which predictors carry the strongest signal."
    )
    what_to_understand = (
        "Strong monotonic drivers like area_sqm typically appear near the root of a Decision Tree "
        "Regressor, while secondary features (age, distance, location) refine deeper leaves."
    )

    return EdaOverviewResponse(
        session_id=session_id,
        dataset_stage=stage,
        row_count=int(len(df)),
        price_histogram=price_hist,
        area_histogram=area_hist,
        bedroom_frequency=bedroom_freq,
        area_vs_price_scatter=scatter_points,
        area_price_correlation=area_price_corr,
        correlation_matrix=CorrelationMatrixData(
            columns=num_cols,
            matrix=matrix,
            top_target_correlations=top_target_corrs,
        ),
        price_by_location=price_by_loc,
        numerical_box_plots=box_plots,
        insight=InsightCard(
            what_happened=what_happened,
            why_it_matters=why_it_matters,
            what_to_understand=what_to_understand,
        ),
    )


def _compute_descriptive_stats(df: pd.DataFrame, col: str) -> DescriptiveStats:
    if col not in df.columns:
        raise StudioError(
            f"Column '{col}' not found in dataset.",
            code="invalid_column",
            status_code=422,
        )
    series = df[col]
    missing = int(series.isna().sum())
    clean = series.dropna()
    count = int(len(clean))
    unique = int(clean.nunique())

    modes = clean.mode()
    mode_val = None
    if len(modes) > 0:
        raw_mode = modes.iloc[0]
        if isinstance(raw_mode, (np.floating, float)):
            mode_val = round(float(raw_mode), 2)
        elif isinstance(raw_mode, (np.integer, int)):
            mode_val = int(raw_mode)
        else:
            mode_val = str(raw_mode)

    if pd.api.types.is_numeric_dtype(series) and count > 0:
        num = clean.astype(float)
        q25 = float(num.quantile(0.25))
        q75 = float(num.quantile(0.75))
        return DescriptiveStats(
            column=col,
            kind="numeric",
            count=count,
            missing=missing,
            unique=unique,
            mean=_safe_float(float(num.mean())),
            median=_safe_float(float(num.median())),
            mode=mode_val,
            variance=_safe_float(float(num.var(ddof=1)) if count > 1 else 0.0),
            std=_safe_float(float(num.std(ddof=1)) if count > 1 else 0.0),
            min=_safe_float(float(num.min())),
            max=_safe_float(float(num.max())),
            q25=_safe_float(q25),
            q75=_safe_float(q75),
            iqr=_safe_float(q75 - q25),
        )

    return DescriptiveStats(
        column=col,
        kind="categorical",
        count=count,
        missing=missing,
        unique=unique,
        mode=mode_val,
    )


def run_interactive_analysis(
    *,
    session_id: str,
    df: pd.DataFrame,
    req: AnalysisBuilderRequest,
) -> AnalysisBuilderResponse:
    """Execute custom univariate, bivariate, or correlation analysis from the Analysis Builder."""
    primary_stats = _compute_descriptive_stats(df, req.column)
    secondary_stats = _compute_descriptive_stats(df, req.second_column) if req.second_column else None

    correlation_res: CorrelationResult | None = None
    histogram: list[HistogramBin] | None = None
    bar_data: list[BarChartPoint] | None = None
    scatter_data: list[ScatterPoint] | None = None

    needs_second = req.analysis_type in ("bivariate", "correlation") or req.chart_type == "scatter"
    if needs_second and not req.second_column:
        raise StudioError(
            "A second column is required for bivariate, correlation, or scatter analysis.",
            code="missing_second_column",
            status_code=422,
        )

    # Compute correlation if both columns are numeric
    if req.second_column and primary_stats.kind == "numeric" and secondary_stats and secondary_stats.kind == "numeric":
        pair = df[[req.column, req.second_column]].dropna().astype(float)
        n = int(len(pair))
        if n > 2:
            pearson = _safe_float(float(pair[req.column].corr(pair[req.second_column], method="pearson")), 4)
            spearman = _safe_float(float(pair[req.column].corr(pair[req.second_column], method="spearman")), 4)
            cov = _safe_float(float(pair[req.column].cov(pair[req.second_column])), 2)
        else:
            pearson, spearman, cov = 0.0, 0.0, 0.0

        abs_r = abs(pearson)
        strength = (
            "strong" if abs_r >= 0.7 else ("moderate" if abs_r >= 0.4 else ("weak" if abs_r >= 0.15 else "negligible"))
        )
        direction = "positive" if pearson >= 0 else "negative"
        correlation_res = CorrelationResult(
            column_a=req.column,
            column_b=req.second_column,
            sample_count=n,
            pearson_r=pearson,
            r_squared=_safe_float(pearson * pearson, 4),
            spearman_rho=spearman,
            covariance=cov,
            interpretation=f"{strength.capitalize()} {direction} linear association (r = {pearson:+.3f}).",
        )

    # Build requested chart payload
    if req.chart_type == "histogram":
        if primary_stats.kind != "numeric":
            raise StudioError(
                f"Histogram requires a numeric column, but '{req.column}' is categorical. Try Bar Chart instead.",
                code="incompatible_chart_type",
                status_code=422,
            )
        histogram = _build_histogram(df[req.column], req.column, bins=12)

    elif req.chart_type == "bar":
        if req.second_column and primary_stats.kind == "categorical" and secondary_stats and secondary_stats.kind == "numeric":
            # Grouped mean of numeric second_column by categorical primary column
            valid = df.dropna(subset=[req.column, req.second_column])
            grouped = valid.groupby(req.column)[req.second_column].agg(["mean", "count"]).reset_index()
            grouped = grouped.sort_values("mean", ascending=False)
            bar_data = [
                BarChartPoint(
                    label=str(row[req.column]),
                    value=_safe_float(float(row["mean"])),
                    count=int(row["count"]),
                )
                for _, row in grouped.iterrows()
            ]
        else:
            # Frequency counts of primary column
            vc = df[req.column].dropna().value_counts().head(15)
            bar_data = [
                BarChartPoint(label=str(k), value=float(v), count=int(v))
                for k, v in vc.items()
            ]

    elif req.chart_type == "scatter":
        if not req.second_column or primary_stats.kind != "numeric" or not secondary_stats or secondary_stats.kind != "numeric":
            raise StudioError(
                "Scatter plot requires two numeric columns.",
                code="incompatible_chart_type",
                status_code=422,
            )
        valid = df.dropna(subset=[req.column, req.second_column])
        scatter_data = [
            ScatterPoint(
                x=round(float(row[req.column]), 2),
                y=round(float(row[req.second_column]), 2),
                label=None if ("location" not in df.columns or pd.isna(row["location"])) else str(row["location"]),
            )
            for _, row in valid.iterrows()
        ]

    if correlation_res:
        summary_note = correlation_res.interpretation
    elif primary_stats.kind == "numeric":
        summary_note = (
            f"'{req.column}' has mean {primary_stats.mean:,.2f}, median {primary_stats.median:,.2f}, "
            f"std {primary_stats.std:,.2f}, and IQR {primary_stats.iqr:,.2f} across {primary_stats.count} non-null rows."
        )
    else:
        summary_note = (
            f"'{req.column}' has {primary_stats.unique} unique value(s); most frequent is "
            f"'{primary_stats.mode}' across {primary_stats.count} non-null rows."
        )

    return AnalysisBuilderResponse(
        session_id=session_id,
        column=req.column,
        second_column=req.second_column,
        analysis_type=req.analysis_type,
        chart_type=req.chart_type,
        primary_stats=primary_stats,
        secondary_stats=secondary_stats,
        correlation=correlation_res,
        histogram=histogram,
        bar_data=bar_data,
        scatter_data=scatter_data,
        summary_note=summary_note,
    )

