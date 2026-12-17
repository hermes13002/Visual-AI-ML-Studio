"""Shared Pydantic schemas and workflow phase enums."""

from enum import Enum
from typing import Literal
from pydantic import BaseModel, Field

TaskType = Literal["regression", "classification", "clustering"]


class PhaseId(str, Enum):
    DATA_UNDERSTANDING = "data_understanding"
    DATA_CLEANING = "data_cleaning"
    EDA = "eda"
    SPLITTING_PREPROCESSING = "splitting_preprocessing"
    FEATURE_ENGINEERING = "feature_engineering"
    MODEL_TRAINING = "model_training"
    EVALUATION_TUNING = "evaluation_tuning"
    LIVE_INFERENCE = "live_inference"


PHASE_ORDER: tuple[PhaseId, ...] = (
    PhaseId.DATA_UNDERSTANDING,
    PhaseId.DATA_CLEANING,
    PhaseId.EDA,
    PhaseId.SPLITTING_PREPROCESSING,
    PhaseId.FEATURE_ENGINEERING,
    PhaseId.MODEL_TRAINING,
    PhaseId.EVALUATION_TUNING,
    PhaseId.LIVE_INFERENCE,
)


class PhaseStatus(str, Enum):
    LOCKED = "locked"
    AVAILABLE = "available"
    COMPLETED = "completed"


class PhaseState(BaseModel):
    id: PhaseId
    index: int
    title: str
    short_description: str
    status: PhaseStatus
    implemented: bool = Field(
        description="Whether this phase's interactive controls are active in the current build."
    )


class DatasetDescriptor(BaseModel):
    name: str
    is_synthetic: bool = True
    disclaimer: str
    record_count: int
    feature_columns: list[str]
    target_column: str | None = None
    random_seed: int = 42


class ExperimentMetadata(BaseModel):
    id: str
    title: str
    subtitle: str
    description: str
    ml_category: str
    task_type: str
    ml_task: TaskType = "regression"
    algorithm: str
    algorithm_class: str
    difficulty: str
    estimated_minutes: int
    dataset: DatasetDescriptor
    workflow_highlights: list[str]
