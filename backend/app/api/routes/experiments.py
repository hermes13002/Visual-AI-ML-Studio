"""Experiment catalog endpoints."""

from fastapi import APIRouter

from app.schemas.common import ExperimentMetadata
from app.services.experiment_catalog import get_experiment, list_experiments

router = APIRouter(prefix="/experiments", tags=["experiments"])


@router.get("", response_model=list[ExperimentMetadata])
def get_experiment_catalog() -> list[ExperimentMetadata]:
    return list_experiments()


@router.get("/{experiment_id}", response_model=ExperimentMetadata)
def get_experiment_detail(experiment_id: str) -> ExperimentMetadata:
    return get_experiment(experiment_id)

