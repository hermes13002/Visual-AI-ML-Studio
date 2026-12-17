"""Experiment catalog definitions (Regression, Classification, Clustering + Custom CSV)."""

from app.core.config import settings
from app.core.exceptions import ExperimentNotFoundError
from app.schemas.common import DatasetDescriptor, ExperimentMetadata
from app.services.dataset_adapters import (
    CHURN_DISCLAIMER,
    CHURN_FEATURES,
    CHURN_TARGET,
    SEGMENTATION_DISCLAIMER,
    SEGMENTATION_FEATURES,
)
from app.services.dataset_generator import (
    FEATURE_COLUMNS,
    SYNTHETIC_DISCLAIMER,
    TARGET_COLUMN,
)

HOUSE_PRICE_EXPERIMENT_ID = "house-price-decision-tree"
CUSTOMER_CHURN_EXPERIMENT_ID = "customer-churn-classification"
CUSTOMER_SEGMENTATION_EXPERIMENT_ID = "customer-segmentation-clustering"
CUSTOM_CSV_EXPERIMENT_ID = "custom-csv-lab"

_CATALOG: dict[str, ExperimentMetadata] = {
    HOUSE_PRICE_EXPERIMENT_ID: ExperimentMetadata(
        id=HOUSE_PRICE_EXPERIMENT_ID,
        title="House Price Prediction",
        subtitle="Multi-Algorithm Tabular Regression Laboratory",
        description=(
            "Explore a synthetic residential property dataset with intentional data-quality "
            "imperfections, clean and analyse it, prevent leakage during splitting and encoding, "
            "engineer features, compare Decision Trees, Linear/Ridge, Random Forests, Gradient "
            "Boosting & KNN, and run live price predictions."
        ),
        ml_category="Supervised Learning",
        task_type="Tabular Regression",
        ml_task="regression",
        algorithm="Decision Tree / Ridge / Random Forest / GBM / KNN",
        algorithm_class="sklearn.tree.DecisionTreeRegressor",
        difficulty="Beginner",
        estimated_minutes=15,
        dataset=DatasetDescriptor(
            name="Synthetic Residential Housing Dataset",
            is_synthetic=True,
            disclaimer=SYNTHETIC_DISCLAIMER,
            record_count=settings.synthetic_dataset_size,
            feature_columns=list(FEATURE_COLUMNS),
            target_column=TARGET_COLUMN,
            random_seed=settings.default_random_seed,
        ),
        workflow_highlights=[
            "Controlled missing values, duplicates, anomalies & label inconsistencies",
            "Leakage-safe train/test split with algorithm-aware scaling & one-hot encoding",
            "Dynamic D3 tree topology, linear coefficients & forest member inspection",
            "Cross-algorithm comparison and live single-record inference with path trace",
        ],
    ),
    CUSTOMER_CHURN_EXPERIMENT_ID: ExperimentMetadata(
        id=CUSTOMER_CHURN_EXPERIMENT_ID,
        title="Customer Churn Prediction",
        subtitle="Binary Classification & Probability Laboratory",
        description=(
            "Predict subscription churn from tenure, monthly charges, support tickets, usage, "
            "and contract type. Clean messy labels and missing values, run stratified train/test "
            "splits, compare Logistic Regression, Decision Trees, Random Forests, Gradient "
            "Boosting & KNN, inspect confusion matrices & ROC curves, and score live accounts."
        ),
        ml_category="Supervised Learning",
        task_type="Binary Classification",
        ml_task="classification",
        algorithm="Logistic / Decision Tree / Random Forest / GBM / KNN",
        algorithm_class="sklearn.tree.DecisionTreeClassifier",
        difficulty="Intermediate",
        estimated_minutes=15,
        dataset=DatasetDescriptor(
            name="Synthetic Subscription Churn Dataset",
            is_synthetic=True,
            disclaimer=CHURN_DISCLAIMER,
            record_count=650,
            feature_columns=list(CHURN_FEATURES),
            target_column=CHURN_TARGET,
            random_seed=settings.default_random_seed,
        ),
        workflow_highlights=[
            "Stratified train/test splitting to preserve churn class balance",
            "Confusion Matrix, ROC Curve, Precision, Recall, F1 & ROC-AUC metrics",
            "Interactive D3 classification tree & Logistic Regression log-odds weights",
            "Live customer risk scoring with real-time class probability bars",
        ],
    ),
    CUSTOMER_SEGMENTATION_EXPERIMENT_ID: ExperimentMetadata(
        id=CUSTOMER_SEGMENTATION_EXPERIMENT_ID,
        title="Customer Segmentation",
        subtitle="Unsupervised Clustering & PCA Projection Laboratory",
        description=(
            "Discover natural customer archetypes without a target label using annual income, "
            "spending score, visit frequency, basket size, and channel preference. Clean and "
            "scale features, compare K-Means, DBSCAN, and Agglomerative Clustering, inspect 2D "
            "PCA cluster maps & centroid profiles, and assign new shoppers live."
        ),
        ml_category="Unsupervised Learning",
        task_type="Clustering",
        ml_task="clustering",
        algorithm="K-Means / DBSCAN / Agglomerative",
        algorithm_class="sklearn.cluster.KMeans",
        difficulty="Intermediate",
        estimated_minutes=15,
        dataset=DatasetDescriptor(
            name="Synthetic Retail Customer Behaviour Dataset",
            is_synthetic=True,
            disclaimer=SEGMENTATION_DISCLAIMER,
            record_count=500,
            feature_columns=list(SEGMENTATION_FEATURES),
            target_column=None,
            random_seed=settings.default_random_seed,
        ),
        workflow_highlights=[
            "Unsupervised workflow with automatic StandardScaler for distance metrics",
            "Silhouette Score, Davies-Bouldin Index & K-Means inertia diagnostics",
            "Interactive 2D PCA cluster scatter plot & per-cluster centroid profiles",
            "Live shopper segment assignment with nearest-centroid distance breakdown",
        ],
    ),
}


def list_experiments() -> list[ExperimentMetadata]:
    return list(_CATALOG.values())


def get_experiment(experiment_id: str) -> ExperimentMetadata:
    experiment = _CATALOG.get(experiment_id)
    if experiment is None:
        raise ExperimentNotFoundError(experiment_id)
    return experiment
