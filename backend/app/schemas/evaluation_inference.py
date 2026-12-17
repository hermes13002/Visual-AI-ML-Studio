"""Pydantic schemas for Phase 7 (Multi-Task Evaluation & Comparison) and Phase 8 (Dynamic Live Inference)."""

from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field

from app.schemas.common import TaskType
from app.schemas.model_training import (
    ClusterPoint2D,
    ClusterProfileItem,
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
    mae: float = 0.0
    mse: float = 0.0
    rmse: float = 0.0
    r2: float = 0.0


class ClassificationMetricSet(BaseModel):
    accuracy: float
    precision: float
    recall: float
    f1: float
    roc_auc: float | None = None


class ConfusionMatrixData(BaseModel):
    labels: list[str]
    matrix: list[list[int]]


class RocPoint(BaseModel):
    fpr: float
    tpr: float


class ClusteringMetricSet(BaseModel):
    silhouette: float | None = None
    davies_bouldin: float | None = None
    inertia: float | None = None
    n_clusters: int = 0
    noise_count: int = 0


class ActualPredictedPoint(BaseModel):
    row_index: int
    actual: float
    predicted: float
    residual: float
    abs_error: float


class SavedComparisonRun(BaseModel):
    run_id: str
    label: str
    task_type: TaskType = "regression"
    algorithm: str = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    created_at: datetime
    parameters: TrainModelRequest
    primary_metric_name: str = "Test R²"
    train_primary_metric: float = 0.0
    test_primary_metric: float = 0.0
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
    task_type: TaskType = "regression"
    algorithm: str = "decision_tree"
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
    # Classification-specific
    classification_train_metrics: ClassificationMetricSet | None = None
    classification_test_metrics: ClassificationMetricSet | None = None
    confusion_matrix: ConfusionMatrixData | None = None
    roc_curve: list[RocPoint] = Field(default_factory=list)
    # Clustering-specific
    clustering_metrics: ClusteringMetricSet | None = None
    pca_points: list[ClusterPoint2D] = Field(default_factory=list)
    cluster_profiles: list[ClusterProfileItem] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Phase 8: Live Inference Schemas (Legacy House Price + Dynamic Any-Dataset)
# ---------------------------------------------------------------------------

class LiveInferenceRequest(BaseModel):
    area_sqm: float = Field(..., gt=0, le=2000)
    bedrooms: int = Field(..., ge=1, le=20)
    bathrooms: float = Field(..., ge=1, le=20)
    property_age: float = Field(..., ge=0, le=200)
    location: str = Field(..., min_length=1, max_length=60)
    distance_to_city_centre: float = Field(..., ge=0, le=200)


class DynamicInferenceRequest(BaseModel):
    features: dict[str, Any]


class FeatureInputField(BaseModel):
    name: str
    kind: str
    min: float | None = None
    max: float | None = None
    default: Any = None
    step: float | None = None
    options: list[str] = Field(default_factory=list)


class InferenceSchemaResponse(BaseModel):
    session_id: str
    task_type: TaskType
    target_column: str | None = None
    algorithm: str
    algorithm_label: str
    fields: list[FeatureInputField]


class LinearContributionItem(BaseModel):
    feature: str
    value: float
    coefficient: float
    contribution: float


class ClassProbabilityItem(BaseModel):
    label: str
    probability: float


class CentroidDistanceItem(BaseModel):
    cluster: int
    distance: float


class LiveInferenceResponse(BaseModel):
    session: ExperimentSessionResponse
    task_type: TaskType = "regression"
    algorithm: str = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    predicted_price: float = 0.0
    predicted_label: str | None = None
    class_probabilities: list[ClassProbabilityItem] = Field(default_factory=list)
    assigned_cluster: int | None = None
    centroid_distances: list[CentroidDistanceItem] = Field(default_factory=list)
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
    # Linear / Ridge / Logistic additive explainability
    linear_intercept: float | None = None
    linear_contributions: list[LinearContributionItem] = Field(default_factory=list)
    # Random Forest ensemble spread
    forest_tree_count: int | None = None
    forest_prediction_std: float | None = None
    forest_prediction_min: float | None = None
    forest_prediction_max: float | None = None
