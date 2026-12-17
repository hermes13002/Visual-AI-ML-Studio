"""Pydantic schemas for Phase 7 (Evaluation & Tuning) and Phase 8 (Live Inference)."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field

from app.schemas.model_training import (
    AlgorithmType,
    DecisionPathStep,
    FeatureImportanceItem,
    TrainModelRequest,
    TreeNodeData,
)
from app.schemas.profiling import HistogramBin
from app.schemas.session import ExperimentSessionResponse


# ---------------------------------------------------------------------------
# Phase 7: Evaluation & Hyperparameter Comparison Schemas
# ---------------------------------------------------------------------------

class RegressionMetricSet(BaseModel):
    mae: float
    mse: float
    rmse: float
    r2: float


class ActualPredictedPoint(BaseModel):
    row_index: int
    actual: float
    predicted: float
    residual: float
    abs_error: float


class SavedComparisonRun(BaseModel):
    run_id: str
    label: str
    algorithm: AlgorithmType = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    created_at: datetime
    parameters: TrainModelRequest
    train_metrics: RegressionMetricSet
    test_metrics: RegressionMetricSet
    tree_depth: int
    node_count: int
    leaf_count: int
    training_duration_ms: float
    is_active: bool = False


class CompareConfigRequest(BaseModel):
    label: str | None = Field(default=None, max_length=60)
    parameters: TrainModelRequest
    activate: bool = False


class EvaluationOverviewResponse(BaseModel):
    session: ExperimentSessionResponse
    trained: bool
    algorithm: AlgorithmType = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    active_parameters: TrainModelRequest
    train_metrics: RegressionMetricSet
    test_metrics: RegressionMetricSet
    r2_gap: float
    fit_diagnosis: str
    tree_depth: int
    node_count: int
    leaf_count: int
    actual_vs_predicted: list[ActualPredictedPoint]
    residual_histogram: list[HistogramBin]
    largest_errors: list[ActualPredictedPoint]
    feature_importances: list[FeatureImportanceItem]
    saved_runs: list[SavedComparisonRun]


# ---------------------------------------------------------------------------
# Phase 8: Live Inference Schemas
# ---------------------------------------------------------------------------

class LiveInferenceRequest(BaseModel):
    area_sqm: float = Field(..., gt=0, le=2000)
    bedrooms: int = Field(..., ge=1, le=20)
    bathrooms: float = Field(..., ge=1, le=20)
    property_age: float = Field(..., ge=0, le=200)
    location: str = Field(..., min_length=1, max_length=60)
    distance_to_city_centre: float = Field(..., ge=0, le=200)


class LinearContributionItem(BaseModel):
    feature: str
    value: float
    coefficient: float
    contribution: float


class LiveInferenceResponse(BaseModel):
    session: ExperimentSessionResponse
    algorithm: AlgorithmType = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    predicted_price: float
    input_features: dict[str, Any]
    derived_features_computed: dict[str, Any]
    # Tree / Forest path explainability
    final_leaf_node_id: int | None = None
    leaf_prediction: float | None = None
    leaf_samples: int | None = None
    leaf_impurity: float | None = None
    node_ids: list[int] = Field(default_factory=list)
    steps: list[DecisionPathStep] = Field(default_factory=list)
    tree_nodes: list[TreeNodeData] = Field(default_factory=list)
    # Linear / Ridge additive explainability
    linear_intercept: float | None = None
    linear_contributions: list[LinearContributionItem] = Field(default_factory=list)
    # Random Forest ensemble spread
    forest_tree_count: int | None = None
    forest_prediction_std: float | None = None
    forest_prediction_min: float | None = None
    forest_prediction_max: float | None = None
