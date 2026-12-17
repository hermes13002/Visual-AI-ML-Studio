"""Pydantic schemas for dataset profiling and interactive data preview."""

from typing import Any, Literal
from pydantic import BaseModel, Field


class HistogramBin(BaseModel):
    bin_label: str
    bin_start: float
    bin_end: float
    count: int


class NumericalSummary(BaseModel):
    count: int
    mean: float
    std: float
    min: float
    q25: float
    median: float
    q75: float
    max: float
    iqr: float
    skewness: float
    outlier_count_iqr: int
    negative_count: int
    histogram: list[HistogramBin]


class CategoryFrequency(BaseModel):
    value: str
    count: int
    pct: float
    is_canonical: bool


class CategoricalSummary(BaseModel):
    count: int
    unique_count: int
    top_value: str | None
    top_freq: int
    canonical_categories: list[str]
    inconsistent_count: int
    frequencies: list[CategoryFrequency]


class ColumnProfile(BaseModel):
    name: str
    role: Literal["feature", "target"]
    dtype: str
    inferred_kind: Literal["numeric", "categorical"]
    description: str
    non_null_count: int
    missing_count: int
    missing_pct: float
    unique_count: int
    sample_values: list[Any]
    quality_notes: list[str] = Field(default_factory=list)
    numerical_summary: NumericalSummary | None = None
    categorical_summary: CategoricalSummary | None = None


class MissingValueStat(BaseModel):
    column: str
    missing_count: int
    missing_pct: float
    non_null_count: int


class DatasetProfileResponse(BaseModel):
    session_id: str
    dataset_stage: str
    is_synthetic: bool = True
    disclaimer: str
    random_seed: int
    total_rows: int
    total_columns: int
    numeric_column_count: int
    categorical_column_count: int
    missing_cells: int
    missing_cell_pct: float
    rows_with_missing: int
    duplicate_rows: int
    anomaly_rows: int
    inconsistent_label_rows: int
    memory_kb: float
    missing_by_column: list[MissingValueStat]
    columns: list[ColumnProfile]


class RowQualityFlags(BaseModel):
    has_missing: bool
    is_duplicate: bool
    is_anomaly: bool
    has_inconsistent_label: bool


class DatasetPreviewRow(BaseModel):
    row_index: int
    values: dict[str, Any]
    flags: RowQualityFlags


class DatasetPreviewResponse(BaseModel):
    session_id: str
    dataset_stage: str
    is_synthetic: bool = True
    disclaimer: str
    random_seed: int
    total_rows: int
    filtered_rows: int
    page: int
    page_size: int
    total_pages: int
    sort_by: str | None
    sort_dir: Literal["asc", "desc"]
    search: str
    quality_filter: str
    columns: list[str]
    rows: list[DatasetPreviewRow]

