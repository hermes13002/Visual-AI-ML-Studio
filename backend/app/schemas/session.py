"""Pydantic schemas for experiment sessions and dataset inspection."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field

from app.schemas.common import ExperimentMetadata, PhaseId, PhaseState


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
    created_at: datetime
    updated_at: datetime
    current_phase: PhaseId
    phases: list[PhaseState]
    dataset_status: DatasetStatusSummary
    model_status: ModelStatusSummary
    recent_events: list[SessionEvent]


class CreateSessionRequest(BaseModel):
    experiment_id: str = "house-price-decision-tree"


class ColumnOverview(BaseModel):
    name: str
    dtype: str
    non_null_count: int
    missing_count: int
    missing_pct: float
    unique_count: int
    role: str = Field(description="'feature' or 'target'")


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

