"""Pydantic schemas for Phase 2 (Data Cleaning) and Phase 3 (EDA)."""

from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field

from app.schemas.profiling import DatasetProfileResponse, HistogramBin
from app.schemas.session import ExperimentSessionResponse


# ---------------------------------------------------------------------------
# Phase 2: Data Cleaning Schemas
# ---------------------------------------------------------------------------

CleaningOperationType = Literal[
    "remove_missing_rows",
    "impute_mean",
    "impute_median",
    "impute_mode",
    "remove_duplicates",
    "remove_domain_anomalies",
    "handle_outliers",
    "fix_dtypes",
    "standardize_categories",
]


class CleaningOperationRequest(BaseModel):
    operation: CleaningOperationType
    column: str | None = Field(
        default=None,
        description="Target column name, or null to apply across applicable columns.",
    )
    outlier_strategy: Literal["remove", "cap"] = "cap"
    iqr_multiplier: float = Field(default=1.5, ge=0.5, le=5.0)


class CleaningHistoryEntry(BaseModel):
    id: str
    timestamp: datetime
    operation: CleaningOperationType
    column: str | None
    rows_before: int
    rows_after: int
    missing_before: int
    missing_after: int
    affected_count: int
    summary: str
    why_it_matters: str


class CleaningStateResponse(BaseModel):
    session: ExperimentSessionResponse
    profile: DatasetProfileResponse
    history: list[CleaningHistoryEntry]
    can_undo: bool
    last_operation_summary: str | None = None


class OutlierRowSample(BaseModel):
    row_index: int
    value: float
    reason: Literal["below_lower_fence", "above_upper_fence"]
    record: dict[str, Any]


class OutlierInspectionResponse(BaseModel):
    session_id: str
    column: str
    iqr_multiplier: float
    q1: float
    q3: float
    iqr: float
    lower_fence: float
    upper_fence: float
    outlier_count: int
    outlier_pct: float
    outliers: list[OutlierRowSample]


# ---------------------------------------------------------------------------
# Phase 3: Exploratory Data Analysis (EDA) Schemas
# ---------------------------------------------------------------------------

class BedroomFrequencyPoint(BaseModel):
    bedrooms: str
    count: int
    avg_price: float


class ScatterPoint(BaseModel):
    x: float
    y: float
    label: str | None = None


class CorrelationPair(BaseModel):
    feature_a: str
    feature_b: str
    correlation: float


class CorrelationMatrixData(BaseModel):
    columns: list[str]
    matrix: list[list[float]]
    top_target_correlations: list[CorrelationPair]


class LocationPriceStat(BaseModel):
    location: str
    count: int
    mean_price: float
    median_price: float
    min_price: float
    q25_price: float
    q75_price: float
    max_price: float


class BoxPlotStat(BaseModel):
    column: str
    count: int
    min: float
    whisker_low: float
    q25: float
    median: float
    q75: float
    whisker_high: float
    max: float
    mean: float
    iqr: float
    outlier_count: int


class InsightCard(BaseModel):
    what_happened: str
    why_it_matters: str
    what_to_understand: str


class EdaOverviewResponse(BaseModel):
    session_id: str
    dataset_stage: str
    row_count: int
    price_histogram: list[HistogramBin]
    area_histogram: list[HistogramBin]
    bedroom_frequency: list[BedroomFrequencyPoint]
    area_vs_price_scatter: list[ScatterPoint]
    area_price_correlation: float
    correlation_matrix: CorrelationMatrixData
    price_by_location: list[LocationPriceStat]
    numerical_box_plots: list[BoxPlotStat]
    insight: InsightCard


class AnalysisBuilderRequest(BaseModel):
    column: str
    analysis_type: Literal["summary_stats", "distribution", "bivariate", "correlation"] = "summary_stats"
    second_column: str | None = None
    chart_type: Literal["histogram", "bar", "scatter", "none"] = "histogram"


class DescriptiveStats(BaseModel):
    column: str
    kind: Literal["numeric", "categorical"]
    count: int
    missing: int
    unique: int
    mean: float | None = None
    median: float | None = None
    mode: Any = None
    variance: float | None = None
    std: float | None = None
    min: float | None = None
    max: float | None = None
    q25: float | None = None
    q75: float | None = None
    iqr: float | None = None


class CorrelationResult(BaseModel):
    column_a: str
    column_b: str
    sample_count: int
    pearson_r: float
    r_squared: float
    spearman_rho: float
    covariance: float
    interpretation: str


class BarChartPoint(BaseModel):
    label: str
    value: float
    count: int


class AnalysisBuilderResponse(BaseModel):
    session_id: str
    column: str
    second_column: str | None
    analysis_type: str
    chart_type: str
    primary_stats: DescriptiveStats
    secondary_stats: DescriptiveStats | None = None
    correlation: CorrelationResult | None = None
    histogram: list[HistogramBin] | None = None
    bar_data: list[BarChartPoint] | None = None
    scatter_data: list[ScatterPoint] | None = None
    summary_note: str

