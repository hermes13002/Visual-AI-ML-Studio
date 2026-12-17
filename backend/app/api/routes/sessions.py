"""Experiment session lifecycle, dataset preview, profiling, and Phase 1 endpoints."""

from typing import Literal
from fastapi import APIRouter, Query

from app.schemas.common import PhaseId
from app.schemas.profiling import DatasetPreviewResponse, DatasetProfileResponse
from app.schemas.session import (
    CreateSessionRequest,
    ExperimentSessionResponse,
    RawDatasetPreviewResponse,
)
from app.services.data_profiling import profile_dataset, query_dataset_preview
from app.services.session_manager import session_manager

router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.post("", response_model=ExperimentSessionResponse, status_code=201)
def create_session(payload: CreateSessionRequest) -> ExperimentSessionResponse:
    session = session_manager.create_session(payload.experiment_id)
    return session_manager.serialize_session(session)


@router.get("/{session_id}", response_model=ExperimentSessionResponse)
def get_session(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.get_session(session_id)
    return session_manager.serialize_session(session)


@router.post("/{session_id}/reset", response_model=ExperimentSessionResponse)
def reset_session(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.reset_session(session_id)
    return session_manager.serialize_session(session)


@router.get("/{session_id}/dataset/raw", response_model=RawDatasetPreviewResponse)
def get_raw_dataset_preview(
    session_id: str,
    limit: int = Query(default=25, ge=5, le=100),
) -> RawDatasetPreviewResponse:
    session = session_manager.get_session(session_id)
    return session_manager.build_raw_dataset_preview(session, limit=limit)


@router.get("/{session_id}/dataset/preview", response_model=DatasetPreviewResponse)
def get_dataset_preview(
    session_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=5, le=100),
    sort_by: str | None = Query(default=None),
    sort_dir: Literal["asc", "desc"] = Query(default="asc"),
    search: str = Query(default=""),
    quality_filter: Literal[
        "all", "missing", "duplicates", "anomalies", "inconsistent_labels"
    ] = Query(default="all"),
) -> DatasetPreviewResponse:
    session = session_manager.get_session(session_id)
    stage, active_df = session.active_dataframe()
    return query_dataset_preview(
        session_id=session.session_id,
        stage=stage,
        df=active_df,
        random_seed=session.experiment.dataset.random_seed,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
        quality_filter=quality_filter,
    )


@router.get("/{session_id}/dataset/profile", response_model=DatasetProfileResponse)
def get_dataset_profile(session_id: str) -> DatasetProfileResponse:
    session = session_manager.get_session(session_id)
    stage, active_df = session.active_dataframe()
    return profile_dataset(
        session_id=session.session_id,
        stage=stage,
        df=active_df,
        random_seed=session.experiment.dataset.random_seed,
    )


@router.post(
    "/{session_id}/phases/data-understanding/complete",
    response_model=ExperimentSessionResponse,
)
def complete_data_understanding(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.get_session(session_id)
    session_manager.complete_phase(
        session,
        PhaseId.DATA_UNDERSTANDING,
        artifact={"inspected_rows": int(len(session.raw_df))},
        reason="Completed Data Understanding and inspected synthetic dataset profile.",
    )
    return session_manager.serialize_session(session)
