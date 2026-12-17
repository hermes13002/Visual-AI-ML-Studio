"""Experiment catalog definitions."""

from app.core.config import settings
from app.core.exceptions import ExperimentNotFoundError
from app.schemas.common import DatasetDescriptor, ExperimentMetadata
from app.services.dataset_generator import (
    FEATURE_COLUMNS,
    SYNTHETIC_DISCLAIMER,
    TARGET_COLUMN,
)

HOUSE_PRICE_EXPERIMENT_ID = "house-price-decision-tree"

_CATALOG: dict[str, ExperimentMetadata] = {
    HOUSE_PRICE_EXPERIMENT_ID: ExperimentMetadata(
        id=HOUSE_PRICE_EXPERIMENT_ID,
        title="House Price Prediction",
        subtitle="Decision Tree Regressor End-to-End Laboratory",
        description=(
            "Explore a synthetic residential property dataset with intentional data-quality "
            "imperfections, clean and analyse it, prevent leakage during splitting and encoding, "
            "engineer domain features, train and inspect an actual Scikit-learn Decision Tree "
            "Regressor, tune hyperparameters, and run live price predictions."
        ),
        ml_category="Supervised Learning",
        task_type="Tabular Regression",
        algorithm="Decision Tree Regressor",
        algorithm_class="sklearn.tree.DecisionTreeRegressor",
        difficulty="Intermediate",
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
            "Leakage-safe train/test split with training-only imputation & one-hot encoding",
            "Dynamic D3 tree topology extracted directly from the fitted Scikit-learn estimator",
            "Interactive hyperparameter sweeps and live single-record inference with decision path",
        ],
    )
}


def list_experiments() -> list[ExperimentMetadata]:
    return list(_CATALOG.values())


def get_experiment(experiment_id: str) -> ExperimentMetadata:
    experiment = _CATALOG.get(experiment_id)
    if experiment is None:
        raise ExperimentNotFoundError(experiment_id)
    return experiment

