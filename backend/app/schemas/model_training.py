"""Pydantic schemas for Phase 6 (Multi-Algorithm Training & Model Inspection)."""

from typing import Any, Literal
from pydantic import BaseModel, Field

from app.schemas.session import ExperimentSessionResponse


AlgorithmType = Literal["decision_tree", "linear_regression", "random_forest"]
TreeCriterion = Literal["squared_error", "friedman_mse", "absolute_error", "poisson"]


class TrainModelRequest(BaseModel):
    algorithm: AlgorithmType = "decision_tree"
    # Decision Tree & Random Forest hyperparameters
    max_depth: int | None = Field(default=4, ge=1, le=25)
    min_samples_split: int = Field(default=2, ge=2, le=100)
    min_samples_leaf: int = Field(default=1, ge=1, le=50)
    criterion: TreeCriterion = "squared_error"
    random_state: int = Field(default=42, ge=0, le=999_999)
    # Random Forest specific
    n_estimators: int = Field(default=50, ge=5, le=200)
    # Linear Regression / Ridge specific
    fit_intercept: bool = True
    alpha: float = Field(default=0.0, ge=0.0, le=1000.0)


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
    impurity: float


class FeatureImportanceItem(BaseModel):
    feature: str
    importance: float


class CoefficientItem(BaseModel):
    feature: str
    coefficient: float


class ObservationOption(BaseModel):
    dataset: Literal["test", "train"]
    row_index: int
    actual_price: float
    predicted_price: float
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
    actual_price: float
    predicted_price: float
    residual: float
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
    algorithm: AlgorithmType = "decision_tree"
    algorithm_label: str = "DecisionTreeRegressor"
    hyperparameters: TrainModelRequest | None = None
    training_duration_ms: float | None = None
    training_samples: int = 0
    test_samples: int = 0
    tree_depth: int = 0
    node_count: int = 0
    leaf_count: int = 0
    n_estimators: int | None = None
    intercept: float | None = None
    train_r2: float | None = None
    test_r2: float | None = None
    test_rmse: float | None = None
    test_mae: float | None = None
    encoded_feature_names: list[str] = Field(default_factory=list)
    feature_importances: list[FeatureImportanceItem] = Field(default_factory=list)
    coefficients: list[CoefficientItem] = Field(default_factory=list)
    nodes: list[TreeNodeData] = Field(default_factory=list)
    sample_observations: list[ObservationOption] = Field(default_factory=list)
