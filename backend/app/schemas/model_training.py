"""Pydantic schemas for Phase 6 (Multi-Task, Multi-Algorithm Training & Model Inspection)."""

from typing import Any, Literal
from pydantic import BaseModel, Field

from app.schemas.common import TaskType
from app.schemas.session import ExperimentSessionResponse


class TrainModelRequest(BaseModel):
    algorithm: str = "decision_tree"
    # Common & backward-compatible tree / linear / forest hyperparameters
    max_depth: int | None = Field(default=4, ge=1, le=25)
    min_samples_split: int = Field(default=2, ge=2, le=100)
    min_samples_leaf: int = Field(default=1, ge=1, le=50)
    criterion: str = "squared_error"
    random_state: int = Field(default=42, ge=0, le=999_999)
    n_estimators: int = Field(default=50, ge=5, le=200)
    fit_intercept: bool = True
    alpha: float = Field(default=0.0, ge=0.0, le=1000.0)
    # Generic extensible hyperparameter bag for all registry algorithms (C, learning_rate, n_neighbors, n_clusters, eps, linkage, etc.)
    extra_params: dict[str, Any] = Field(default_factory=dict)

    def merged_params(self) -> dict[str, Any]:
        base = {
            "max_depth": self.max_depth,
            "min_samples_split": self.min_samples_split,
            "min_samples_leaf": self.min_samples_leaf,
            "criterion": self.criterion,
            "random_state": self.random_state,
            "n_estimators": self.n_estimators,
            "fit_intercept": self.fit_intercept,
            "alpha": self.alpha,
        }
        base.update(self.extra_params)
        return base


class TreeNodeData(BaseModel):
    node_id: int
    depth: int
    is_leaf: bool
    feature_name: str | None = None
    threshold: float | None = None
    split_rule: str | None = None
    left_child_id: int | None = None
    right_child_id: int | None = None
    samples: int
    predicted_value: float
    predicted_label: str | None = None
    impurity: float


class FeatureImportanceItem(BaseModel):
    feature: str
    importance: float


class CoefficientItem(BaseModel):
    feature: str
    coefficient: float


class ClusterPoint2D(BaseModel):
    row_index: int
    x: float
    y: float
    cluster: int


class ClusterProfileItem(BaseModel):
    cluster: int
    count: int
    pct: float
    feature_means: dict[str, float] = Field(default_factory=dict)


class ObservationOption(BaseModel):
    dataset: Literal["test", "train"]
    row_index: int
    actual_price: float = 0.0
    predicted_price: float = 0.0
    actual_label: str | None = None
    predicted_label: str | None = None
    summary_label: str


class DecisionPathStep(BaseModel):
    node_id: int
    depth: int
    is_leaf: bool
    feature_name: str | None = None
    threshold: float | None = None
    observation_value: float | None = None
    direction: Literal["left", "right", "leaf"]
    rule_text: str
    predicted_value: float
    samples: int


class DecisionPathResponse(BaseModel):
    session_id: str
    dataset: Literal["test", "train"]
    row_index: int
    actual_price: float = 0.0
    predicted_price: float = 0.0
    residual: float = 0.0
    actual_label: str | None = None
    predicted_label: str | None = None
    input_features: dict[str, Any]
    node_ids: list[int]
    steps: list[DecisionPathStep]


class ForestTreeResponse(BaseModel):
    session_id: str
    tree_index: int
    total_trees: int
    tree_depth: int
    node_count: int
    leaf_count: int
    nodes: list[TreeNodeData]


class ModelTrainingResponse(BaseModel):
    session: ExperimentSessionResponse
    trained: bool
    task_type: TaskType = "regression"
    algorithm: str = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    requires_scaling: bool = False
    hyperparameters: TrainModelRequest | None = None
    training_duration_ms: float | None = None
    training_samples: int = 0
    test_samples: int = 0
    tree_depth: int = 0
    node_count: int = 0
    leaf_count: int = 0
    n_estimators: int | None = None
    intercept: float | None = None
    primary_metric_name: str = "Test R²"
    primary_metric_value: float | None = None
    train_primary_metric: float | None = None
    train_r2: float | None = None
    test_r2: float | None = None
    test_rmse: float | None = None
    test_mae: float | None = None
    # Classification
    class_labels: list[str] = Field(default_factory=list)
    # Clustering
    cluster_count: int | None = None
    silhouette_score: float | None = None
    davies_bouldin_score: float | None = None
    inertia: float | None = None
    pca_variance_explained: list[float] = Field(default_factory=list)
    pca_points: list[ClusterPoint2D] = Field(default_factory=list)
    cluster_profiles: list[ClusterProfileItem] = Field(default_factory=list)
    # Shared inspection payloads
    encoded_feature_names: list[str] = Field(default_factory=list)
    feature_importances: list[FeatureImportanceItem] = Field(default_factory=list)
    coefficients: list[CoefficientItem] = Field(default_factory=list)
    nodes: list[TreeNodeData] = Field(default_factory=list)
    sample_observations: list[ObservationOption] = Field(default_factory=list)
