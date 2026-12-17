"""Declarative multi-task Scikit-learn Algorithm Registry (Regression, Classification, Clustering)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field
from sklearn.cluster import AgglomerativeClustering, DBSCAN, KMeans
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import LinearRegression, LogisticRegression, Ridge
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from app.core.exceptions import StudioError
from app.services.dataset_adapters import TaskType


class HyperparamSpec(BaseModel):
    name: str
    label: str
    kind: Literal["int", "float", "select", "bool", "nullable_int"]
    default: Any
    min: float | None = None
    max: float | None = None
    step: float | None = None
    options: list[str] = Field(default_factory=list)
    description: str = ""


class AlgorithmSpec(BaseModel):
    id: str
    name: str
    sklearn_class: str
    task_type: TaskType
    family: Literal["tree", "ensemble", "linear", "neighbors", "clustering"]
    requires_scaling: bool
    supports_tree_viz: bool = False
    supports_coefficients: bool = False
    supports_feature_importance: bool = False
    description: str
    hyperparameters: list[HyperparamSpec]


ALGORITHM_REGISTRY: dict[str, AlgorithmSpec] = {
    # -----------------------------------------------------------------------
    # REGRESSION
    # -----------------------------------------------------------------------
    "decision_tree": AlgorithmSpec(
        id="decision_tree",
        name="Decision Tree Regressor",
        sklearn_class="sklearn.tree.DecisionTreeRegressor",
        task_type="regression",
        family="tree",
        requires_scaling=False,
        supports_tree_viz=True,
        supports_feature_importance=True,
        description="Interpretable recursive feature-threshold partitioning.",
        hyperparameters=[
            HyperparamSpec(name="max_depth", label="max_depth", kind="nullable_int", default=4, min=1, max=15, step=1),
            HyperparamSpec(name="min_samples_split", label="min_samples_split", kind="int", default=2, min=2, max=40, step=1),
            HyperparamSpec(name="min_samples_leaf", label="min_samples_leaf", kind="int", default=1, min=1, max=25, step=1),
            HyperparamSpec(
                name="criterion",
                label="criterion",
                kind="select",
                default="squared_error",
                options=["squared_error", "friedman_mse", "absolute_error", "poisson"],
            ),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "linear_regression": AlgorithmSpec(
        id="linear_regression",
        name="Linear / Ridge Regression",
        sklearn_class="sklearn.linear_model.LinearRegression / Ridge",
        task_type="regression",
        family="linear",
        requires_scaling=False,
        supports_coefficients=True,
        supports_feature_importance=True,
        description="Additive linear model with optional L2 Ridge shrinkage (alpha > 0).",
        hyperparameters=[
            HyperparamSpec(
                name="alpha",
                label="L2 penalty (alpha)",
                kind="float",
                default=0.0,
                min=0.0,
                max=100.0,
                step=0.5,
                description="0 uses ordinary least squares; >0 switches to Ridge L2 regularization.",
            ),
            HyperparamSpec(name="fit_intercept", label="fit_intercept", kind="bool", default=True),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "random_forest": AlgorithmSpec(
        id="random_forest",
        name="Random Forest Regressor",
        sklearn_class="sklearn.ensemble.RandomForestRegressor",
        task_type="regression",
        family="ensemble",
        requires_scaling=False,
        supports_tree_viz=True,
        supports_feature_importance=True,
        description="Bagged ensemble of decision trees reducing variance and overfitting.",
        hyperparameters=[
            HyperparamSpec(name="n_estimators", label="n_estimators", kind="int", default=50, min=10, max=150, step=5),
            HyperparamSpec(name="max_depth", label="max_depth", kind="nullable_int", default=6, min=1, max=15, step=1),
            HyperparamSpec(name="min_samples_split", label="min_samples_split", kind="int", default=2, min=2, max=40, step=1),
            HyperparamSpec(name="min_samples_leaf", label="min_samples_leaf", kind="int", default=1, min=1, max=25, step=1),
            HyperparamSpec(
                name="criterion",
                label="criterion",
                kind="select",
                default="squared_error",
                options=["squared_error", "friedman_mse", "absolute_error", "poisson"],
            ),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "gradient_boosting": AlgorithmSpec(
        id="gradient_boosting",
        name="Gradient Boosting Regressor",
        sklearn_class="sklearn.ensemble.GradientBoostingRegressor",
        task_type="regression",
        family="ensemble",
        requires_scaling=False,
        supports_feature_importance=True,
        description="Sequential boosted trees fitting residual errors stage by stage.",
        hyperparameters=[
            HyperparamSpec(name="n_estimators", label="n_estimators", kind="int", default=80, min=10, max=200, step=10),
            HyperparamSpec(name="learning_rate", label="learning_rate", kind="float", default=0.1, min=0.01, max=0.5, step=0.01),
            HyperparamSpec(name="max_depth", label="max_depth", kind="int", default=3, min=1, max=10, step=1),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "knn_regressor": AlgorithmSpec(
        id="knn_regressor",
        name="K-Nearest Neighbors Regressor",
        sklearn_class="sklearn.neighbors.KNeighborsRegressor",
        task_type="regression",
        family="neighbors",
        requires_scaling=True,
        description="Distance-weighted local averaging (automatically applies StandardScaler).",
        hyperparameters=[
            HyperparamSpec(name="n_neighbors", label="n_neighbors (K)", kind="int", default=7, min=1, max=35, step=1),
            HyperparamSpec(name="weights", label="weights", kind="select", default="distance", options=["uniform", "distance"]),
        ],
    ),
    # -----------------------------------------------------------------------
    # CLASSIFICATION
    # -----------------------------------------------------------------------
    "decision_tree_classifier": AlgorithmSpec(
        id="decision_tree_classifier",
        name="Decision Tree Classifier",
        sklearn_class="sklearn.tree.DecisionTreeClassifier",
        task_type="classification",
        family="tree",
        requires_scaling=False,
        supports_tree_viz=True,
        supports_feature_importance=True,
        description="Interpretable classification tree with live D3 split inspection.",
        hyperparameters=[
            HyperparamSpec(name="max_depth", label="max_depth", kind="nullable_int", default=4, min=1, max=15, step=1),
            HyperparamSpec(name="min_samples_split", label="min_samples_split", kind="int", default=2, min=2, max=40, step=1),
            HyperparamSpec(name="min_samples_leaf", label="min_samples_leaf", kind="int", default=1, min=1, max=25, step=1),
            HyperparamSpec(name="criterion", label="criterion", kind="select", default="gini", options=["gini", "entropy", "log_loss"]),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "logistic_regression": AlgorithmSpec(
        id="logistic_regression",
        name="Logistic Regression",
        sklearn_class="sklearn.linear_model.LogisticRegression",
        task_type="classification",
        family="linear",
        requires_scaling=True,
        supports_coefficients=True,
        supports_feature_importance=True,
        description="Linear log-odds classifier with StandardScaler and L2 regularization.",
        hyperparameters=[
            HyperparamSpec(name="C", label="Inverse regularization (C)", kind="float", default=1.0, min=0.05, max=20.0, step=0.1),
            HyperparamSpec(name="max_iter", label="max_iter", kind="int", default=500, min=100, max=2000, step=100),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "random_forest_classifier": AlgorithmSpec(
        id="random_forest_classifier",
        name="Random Forest Classifier",
        sklearn_class="sklearn.ensemble.RandomForestClassifier",
        task_type="classification",
        family="ensemble",
        requires_scaling=False,
        supports_tree_viz=True,
        supports_feature_importance=True,
        description="Bagged ensemble of classification trees with member-tree inspection.",
        hyperparameters=[
            HyperparamSpec(name="n_estimators", label="n_estimators", kind="int", default=60, min=10, max=150, step=5),
            HyperparamSpec(name="max_depth", label="max_depth", kind="nullable_int", default=6, min=1, max=15, step=1),
            HyperparamSpec(name="min_samples_leaf", label="min_samples_leaf", kind="int", default=1, min=1, max=25, step=1),
            HyperparamSpec(name="criterion", label="criterion", kind="select", default="gini", options=["gini", "entropy", "log_loss"]),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "gradient_boosting_classifier": AlgorithmSpec(
        id="gradient_boosting_classifier",
        name="Gradient Boosting Classifier",
        sklearn_class="sklearn.ensemble.GradientBoostingClassifier",
        task_type="classification",
        family="ensemble",
        requires_scaling=False,
        supports_feature_importance=True,
        description="Stage-wise boosted classification trees optimizing log-loss.",
        hyperparameters=[
            HyperparamSpec(name="n_estimators", label="n_estimators", kind="int", default=80, min=10, max=200, step=10),
            HyperparamSpec(name="learning_rate", label="learning_rate", kind="float", default=0.1, min=0.01, max=0.5, step=0.01),
            HyperparamSpec(name="max_depth", label="max_depth", kind="int", default=3, min=1, max=10, step=1),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "knn_classifier": AlgorithmSpec(
        id="knn_classifier",
        name="K-Nearest Neighbors Classifier",
        sklearn_class="sklearn.neighbors.KNeighborsClassifier",
        task_type="classification",
        family="neighbors",
        requires_scaling=True,
        description="Distance-based neighborhood voting classifier with automatic scaling.",
        hyperparameters=[
            HyperparamSpec(name="n_neighbors", label="n_neighbors (K)", kind="int", default=7, min=1, max=35, step=1),
            HyperparamSpec(name="weights", label="weights", kind="select", default="distance", options=["uniform", "distance"]),
        ],
    ),
    # -----------------------------------------------------------------------
    # CLUSTERING (UNSUPERVISED)
    # -----------------------------------------------------------------------
    "kmeans": AlgorithmSpec(
        id="kmeans",
        name="K-Means Clustering",
        sklearn_class="sklearn.cluster.KMeans",
        task_type="clustering",
        family="clustering",
        requires_scaling=True,
        description="Partitions observations into K spherical clusters minimizing within-cluster inertia.",
        hyperparameters=[
            HyperparamSpec(name="n_clusters", label="n_clusters (K)", kind="int", default=4, min=2, max=10, step=1),
            HyperparamSpec(name="random_state", label="random_state", kind="int", default=42, min=0, max=999999, step=1),
        ],
    ),
    "dbscan": AlgorithmSpec(
        id="dbscan",
        name="DBSCAN Density Clustering",
        sklearn_class="sklearn.cluster.DBSCAN",
        task_type="clustering",
        family="clustering",
        requires_scaling=True,
        description="Discovers arbitrarily shaped dense clusters and flags sparse outliers as noise (-1).",
        hyperparameters=[
            HyperparamSpec(name="eps", label="eps (neighborhood radius)", kind="float", default=1.2, min=0.2, max=5.0, step=0.1),
            HyperparamSpec(name="min_samples", label="min_samples", kind="int", default=5, min=2, max=25, step=1),
        ],
    ),
    "agglomerative": AlgorithmSpec(
        id="agglomerative",
        name="Agglomerative Hierarchical Clustering",
        sklearn_class="sklearn.cluster.AgglomerativeClustering",
        task_type="clustering",
        family="clustering",
        requires_scaling=True,
        description="Bottom-up hierarchical clustering merging closest pairs of clusters.",
        hyperparameters=[
            HyperparamSpec(name="n_clusters", label="n_clusters (K)", kind="int", default=4, min=2, max=10, step=1),
            HyperparamSpec(name="linkage", label="linkage", kind="select", default="ward", options=["ward", "complete", "average"]),
        ],
    ),
}


def list_algorithms(task_type: TaskType | None = None) -> list[AlgorithmSpec]:
    items = list(ALGORITHM_REGISTRY.values())
    if task_type is not None:
        return [a for a in items if a.task_type == task_type]
    return items


def get_algorithm_spec(algorithm_id: str) -> AlgorithmSpec:
    spec = ALGORITHM_REGISTRY.get(algorithm_id)
    if spec is None:
        raise StudioError(
            f"Unsupported algorithm '{algorithm_id}'.",
            code="unknown_algorithm",
            status_code=422,
        )
    return spec


def default_algorithm_for_task(task_type: TaskType) -> str:
    if task_type == "classification":
        return "decision_tree_classifier"
    if task_type == "clustering":
        return "kmeans"
    return "decision_tree"


def build_estimator_from_registry(
    algorithm_id: str,
    params: dict[str, Any],
) -> tuple[Any, str, AlgorithmSpec]:
    """Instantiate a real Scikit-learn estimator from the declarative registry."""
    spec = get_algorithm_spec(algorithm_id)
    rs = int(params.get("random_state", 42))

    if algorithm_id == "decision_tree":
        return (
            DecisionTreeRegressor(
                max_depth=params.get("max_depth", 4),
                min_samples_split=int(params.get("min_samples_split", 2)),
                min_samples_leaf=int(params.get("min_samples_leaf", 1)),
                criterion=str(params.get("criterion", "squared_error")),
                random_state=rs,
            ),
            "DecisionTreeRegressor",
            spec,
        )

    if algorithm_id == "linear_regression":
        alpha = float(params.get("alpha", 0.0))
        fit_intercept = bool(params.get("fit_intercept", True))
        if alpha > 0:
            return (
                Ridge(alpha=alpha, fit_intercept=fit_intercept, random_state=rs),
                f"Ridge (α={alpha:g})",
                spec,
            )
        return LinearRegression(fit_intercept=fit_intercept), "LinearRegression", spec

    if algorithm_id == "random_forest":
        n_est = int(params.get("n_estimators", 50))
        return (
            RandomForestRegressor(
                n_estimators=n_est,
                max_depth=params.get("max_depth", 6),
                min_samples_split=int(params.get("min_samples_split", 2)),
                min_samples_leaf=int(params.get("min_samples_leaf", 1)),
                criterion=str(params.get("criterion", "squared_error")),
                random_state=rs,
                n_jobs=-1,
            ),
            f"RandomForest ({n_est} trees)",
            spec,
        )

    if algorithm_id == "gradient_boosting":
        n_est = int(params.get("n_estimators", 80))
        lr = float(params.get("learning_rate", 0.1))
        return (
            GradientBoostingRegressor(
                n_estimators=n_est,
                learning_rate=lr,
                max_depth=int(params.get("max_depth") or 3),
                random_state=rs,
            ),
            f"GradientBoosting ({n_est}, lr={lr:g})",
            spec,
        )

    if algorithm_id == "knn_regressor":
        k = int(params.get("n_neighbors", 7))
        weights = str(params.get("weights", "distance"))
        return KNeighborsRegressor(n_neighbors=k, weights=weights), f"KNN Regressor (k={k})", spec

    if algorithm_id == "decision_tree_classifier":
        return (
            DecisionTreeClassifier(
                max_depth=params.get("max_depth", 4),
                min_samples_split=int(params.get("min_samples_split", 2)),
                min_samples_leaf=int(params.get("min_samples_leaf", 1)),
                criterion=str(params.get("criterion", "gini")),
                random_state=rs,
            ),
            "DecisionTreeClassifier",
            spec,
        )

    if algorithm_id == "logistic_regression":
        c_val = float(params.get("C", 1.0))
        max_iter = int(params.get("max_iter", 500))
        return (
            LogisticRegression(C=c_val, max_iter=max_iter, random_state=rs),
            f"LogisticRegression (C={c_val:g})",
            spec,
        )

    if algorithm_id == "random_forest_classifier":
        n_est = int(params.get("n_estimators", 60))
        return (
            RandomForestClassifier(
                n_estimators=n_est,
                max_depth=params.get("max_depth", 6),
                min_samples_leaf=int(params.get("min_samples_leaf", 1)),
                criterion=str(params.get("criterion", "gini")),
                random_state=rs,
                n_jobs=-1,
            ),
            f"RandomForestClassifier ({n_est} trees)",
            spec,
        )

    if algorithm_id == "gradient_boosting_classifier":
        n_est = int(params.get("n_estimators", 80))
        lr = float(params.get("learning_rate", 0.1))
        return (
            GradientBoostingClassifier(
                n_estimators=n_est,
                learning_rate=lr,
                max_depth=int(params.get("max_depth") or 3),
                random_state=rs,
            ),
            f"GradientBoostingClassifier ({n_est}, lr={lr:g})",
            spec,
        )

    if algorithm_id == "knn_classifier":
        k = int(params.get("n_neighbors", 7))
        weights = str(params.get("weights", "distance"))
        return KNeighborsClassifier(n_neighbors=k, weights=weights), f"KNN Classifier (k={k})", spec

    if algorithm_id == "kmeans":
        k = int(params.get("n_clusters", 4))
        return KMeans(n_clusters=k, n_init="auto", random_state=rs), f"K-Means (k={k})", spec

    if algorithm_id == "dbscan":
        eps = float(params.get("eps", 1.2))
        min_s = int(params.get("min_samples", 5))
        return DBSCAN(eps=eps, min_samples=min_s), f"DBSCAN (eps={eps:g}, min={min_s})", spec

    if algorithm_id == "agglomerative":
        k = int(params.get("n_clusters", 4))
        linkage = str(params.get("linkage", "ward"))
        return (
            AgglomerativeClustering(n_clusters=k, linkage=linkage),
            f"Agglomerative (k={k}, {linkage})",
            spec,
        )

    raise StudioError(f"Algorithm '{algorithm_id}' has no builder.", status_code=500)

