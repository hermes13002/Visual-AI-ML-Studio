"""Pydantic schemas for experiment sessions, CSV upload, and dataset inspection."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field

from app.schemas.common import ExperimentMetadata, PhaseId, PhaseState, TaskType


class DatasetStatusSummary(BaseModel):
    stage: str = Field(description="Current dataset lifecycle stage, e.g. 'raw', 'cleaned', 'split'.")
    row_count: int
    column_count: int
    missing_cell_count: int
    duplicate_row_count: int
    anomaly_row_count: int = 0
    inconsistent_label_count: int = 0
    is_synthetic: bool = True
    random_seed: int


class ModelStatusSummary(BaseModel):
    trained: bool = False
    algorithm: str = "DecisionTreeRegressor"
    task_type: TaskType = "regression"
    primary_metric_name: str = "Test R²"
    primary_metric_value: float | None = None
    train_r2: float | None = None
    test_r2: float | None = None
    test_rmse: float | None = None
    tree_depth: int | None = None
    leaf_count: int | None = None


class SessionEvent(BaseModel):
    timestamp: datetime
    phase_id: PhaseId | None = None
    event_type: str
    message: str
    invalidated_phases: list[PhaseId] = Field(default_factory=list)


class ExperimentSessionResponse(BaseModel):
    session_id: str
    experiment_code: str = Field(description="Human-readable session identity, e.g. EXP-001.")
    experiment: ExperimentMetadata
    task_type: TaskType = "regression"
    target_column: str | None = "price"
    ignored_columns: list[str] = Field(default_factory=list)
    available_columns: list[str] = Field(default_factory=list)
    is_custom_csv: bool = False
    created_at: datetime
    updated_at: datetime
    current_phase: PhaseId
    phases: list[PhaseState]
    dataset_status: DatasetStatusSummary
    model_status: ModelStatusSummary
    recent_events: list[SessionEvent]


class CreateSessionRequest(BaseModel):
    experiment_id: str = "house-price-decision-tree"


class CreateCsvSessionRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=120)
    csv_content: str = Field(..., min_length=10)
    title: str | None = Field(default=None, max_length=100)
    task_type: TaskType | None = None
    target_column: str | None = None


class UpdateSessionConfigRequest(BaseModel):
    task_type: TaskType
    target_column: str | None = None
    ignored_columns: list[str] = Field(default_factory=list)


class ColumnOverview(BaseModel):
    name: str
    dtype: str
    non_null_count: int
    missing_count: int
    missing_pct: float
    unique_count: int
    role: str = Field(description="'feature', 'target', or 'ignored'")


class RawDatasetPreviewResponse(BaseModel):
    session_id: str
    is_synthetic: bool = True
    disclaimer: str
    random_seed: int
    total_rows: int
    total_columns: int
    duplicate_rows: int
    missing_cells: int
    columns: list[ColumnOverview]
    preview_rows: list[dict[str, Any]]
