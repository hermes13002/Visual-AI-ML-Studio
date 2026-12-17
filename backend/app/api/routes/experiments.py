"""Experiment catalog and declarative algorithm registry endpoints."""

from fastapi import APIRouter, Query

from app.schemas.common import ExperimentMetadata, TaskType
from app.services.algorithm_registry import AlgorithmSpec, list_algorithms
from app.services.experiment_catalog import get_experiment, list_experiments

router = APIRouter(prefix="/experiments", tags=["experiments"])
algorithms_router = APIRouter(prefix="/algorithms", tags=["algorithms"])


@router.get("", response_model=list[ExperimentMetadata])
def get_experiment_catalog() -> list[ExperimentMetadata]:
    return list_experiments()


@router.get("/{experiment_id}", response_model=ExperimentMetadata)
def get_experiment_detail(experiment_id: str) -> ExperimentMetadata:
    return get_experiment(experiment_id)


@algorithms_router.get("", response_model=list[AlgorithmSpec])
def get_algorithm_registry(
    task_type: TaskType | None = Query(default=None),
) -> list[AlgorithmSpec]:
    return list_algorithms(task_type=task_type)
