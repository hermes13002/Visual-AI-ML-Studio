"""Pydantic schemas for Phase 4 (Splitting & Preprocessing) and Phase 5 (Feature Engineering)."""

from typing import Any, Literal
from pydantic import BaseModel, Field, model_validator

from app.schemas.session import ExperimentSessionResponse


# ---------------------------------------------------------------------------
# Phase 4: Splitting & Preprocessing Schemas
# ---------------------------------------------------------------------------

class SplitConfigRequest(BaseModel):
    train_pct: int = Field(default=80, ge=50, le=90)
    test_pct: int = Field(default=20, ge=10, le=50)
    random_seed: int = Field(default=42, ge=0, le=999_999)
    shuffle: bool = True

    @model_validator(mode="after")
    def validate_percentages(self) -> "SplitConfigRequest":
        if self.train_pct + self.test_pct != 100:
            raise ValueError("train_pct + test_pct must equal 100.")
        return self


class SplitTargetSummary(BaseModel):
    count: int
    mean: float
    median: float
    std: float
    min: float
    max: float


class SplitHistogramComparisonBin(BaseModel):
    bin_label: str
    train_count: int
    test_count: int


class SplitLocationDistribution(BaseModel):
    location: str
    train_count: int
    test_count: int


class TransformationColumnInfo(BaseModel):
    source_column: str
    kind: Literal["numeric", "categorical"]
    imputer_strategy: str
    learned_fill_value: Any
    encoder: str
    output_columns: list[str]


class PreprocessingPreviewRow(BaseModel):
    row_index: int
    original: dict[str, Any]
    encoded: dict[str, float]


class SplitPreprocessingResponse(BaseModel):
    session: ExperimentSessionResponse
    configured: bool
    config: SplitConfigRequest
    total_rows_before_split: int
    dropped_missing_target_rows: int
    total_usable_rows: int
    train_rows: int
    test_rows: int
    train_pct_actual: float
    test_pct_actual: float
    numeric_features: list[str]
    categorical_features: list[str]
    encoded_feature_names: list[str]
    scaling_explanation: str
    leakage_guard_note: str
    train_target_summary: SplitTargetSummary
    test_target_summary: SplitTargetSummary
    target_distribution: list[SplitHistogramComparisonBin]
    location_distribution: list[SplitLocationDistribution]
    transformations: list[TransformationColumnInfo]
    preview_rows: list[PreprocessingPreviewRow]


# ---------------------------------------------------------------------------
# Phase 5: Feature Engineering Schemas
# ---------------------------------------------------------------------------

DerivedFeatureName = Literal[
    "area_per_bedroom",
    "bathrooms_per_bedroom",
    "property_age_group",
    "distance_category",
]


class DerivedFeatureCatalogItem(BaseModel):
    name: DerivedFeatureName
    label: str
    kind: Literal["numeric", "categorical"]
    formula: str
    description: str
    source_columns: list[str]
    guard_rule: str
    is_active: bool


class FeaturePreviewSample(BaseModel):
    row_index: int
    inputs: dict[str, Any]
    derived_value: Any


class FeaturePreviewResponse(BaseModel):
    session_id: str
    feature: DerivedFeatureCatalogItem
    valid_count: int
    guarded_count: int
    total_train_rows: int
    numeric_summary: dict[str, float] | None = None
    correlation_with_price: float | None = None
    category_counts: list[dict[str, Any]] | None = None
    samples: list[FeaturePreviewSample]


class FeatureActionRequest(BaseModel):
    feature_name: DerivedFeatureName


class FeatureEngineeringStateResponse(BaseModel):
    session: ExperimentSessionResponse
    base_features: list[str]
    active_derived_features: list[DerivedFeatureName]
    catalog: list[DerivedFeatureCatalogItem]
    encoded_feature_names: list[str]
    encoded_feature_count: int
    train_shape: list[int]
    test_shape: list[int]
    preview_rows: list[PreprocessingPreviewRow]

