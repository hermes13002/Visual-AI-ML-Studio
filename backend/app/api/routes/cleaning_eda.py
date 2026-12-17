"""API routes for Phase 2 (Data Cleaning) and Phase 3 (Exploratory Data Analysis)."""

from fastapi import APIRouter, Query

from app.schemas.cleaning_eda import (
    AnalysisBuilderRequest,
    AnalysisBuilderResponse,
    CleaningOperationRequest,
    CleaningStateResponse,
    EdaOverviewResponse,
    OutlierInspectionResponse,
)
from app.schemas.common import PhaseId
from app.schemas.session import ExperimentSessionResponse
from app.services.data_cleaning import inspect_iqr_outliers
from app.services.data_profiling import profile_dataset
from app.services.eda_service import compute_eda_overview, run_interactive_analysis
from app.services.session_manager import session_manager

router = APIRouter(prefix="/sessions/{session_id}", tags=["cleaning-and-eda"])


def _build_cleaning_state_response(
    session_id: str,
    last_summary: str | None = None,
) -> CleaningStateResponse:
    session = session_manager.get_session(session_id)
    stage, active_df = session.active_dataframe()
    profile = profile_dataset(
        session_id=session.session_id,
        stage=stage,
        df=active_df,
        random_seed=session.experiment.dataset.random_seed,
    )
    return CleaningStateResponse(
        session=session_manager.serialize_session(session),
        profile=profile,
        history=list(reversed(session.cleaning_history)),
        can_undo=len(session.cleaning_history) > 0,
        last_operation_summary=last_summary,
    )


# ---------------------------------------------------------------------------
# Phase 2: Data Cleaning
# ---------------------------------------------------------------------------

@router.get("/cleaning", response_model=CleaningStateResponse)
def get_cleaning_state(session_id: str) -> CleaningStateResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.DATA_CLEANING)
    return _build_cleaning_state_response(session_id)


@router.post("/cleaning/apply", response_model=CleaningStateResponse)
def apply_cleaning(
    session_id: str,
    payload: CleaningOperationRequest,
) -> CleaningStateResponse:
    session = session_manager.get_session(session_id)
    entry = session_manager.apply_cleaning_step(session, payload)
    return _build_cleaning_state_response(session_id, last_summary=entry.summary)


@router.post("/cleaning/undo", response_model=CleaningStateResponse)
def undo_cleaning(session_id: str) -> CleaningStateResponse:
    session = session_manager.get_session(session_id)
    reverted = session_manager.undo_cleaning_step(session)
    return _build_cleaning_state_response(
        session_id,
        last_summary=f"Undid: {reverted.summary}",
    )


@router.get("/cleaning/outliers", response_model=OutlierInspectionResponse)
def inspect_outliers(
    session_id: str,
    column: str = Query(default="price"),
    iqr_multiplier: float = Query(default=1.5, ge=0.5, le=5.0),
) -> OutlierInspectionResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.DATA_CLEANING)
    _, active_df = session.active_dataframe()
    return inspect_iqr_outliers(
        session_id=session.session_id,
        df=active_df,
        column=column,
        iqr_multiplier=iqr_multiplier,
    )


@router.post("/phases/data-cleaning/complete", response_model=ExperimentSessionResponse)
def complete_data_cleaning(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.get_session(session_id)
    stage, active_df = session.active_dataframe()
    if session.cleaned_df is None:
        # Snapshot raw_df as cleaned_df when user completes cleaning without modifications
        session.cleaned_df = session.raw_df.copy()
        stage, active_df = session.active_dataframe()
    ops_count = len(session.cleaning_history)
    reason = (
        f"Completed Data Cleaning ({ops_count} operation(s); "
        f"{len(active_df)} rows, {int(active_df.isna().sum().sum())} missing cells remaining)."
        if ops_count > 0
        else (
            f"Completed Data Cleaning with 0 operations (working dataset remains raw: "
            f"{len(active_df)} rows, {int(active_df.isna().sum().sum())} missing cells)."
        )
    )
    session_manager.complete_phase(
        session,
        PhaseId.DATA_CLEANING,
        artifact={
            "operations_count": ops_count,
            "remaining_rows": int(len(active_df)),
            "remaining_missing": int(active_df.isna().sum().sum()),
            "stage": stage,
        },
        reason=reason,
    )
    return session_manager.serialize_session(session)


# ---------------------------------------------------------------------------
# Phase 3: Exploratory Data Analysis (EDA)
# ---------------------------------------------------------------------------

@router.get("/eda/overview", response_model=EdaOverviewResponse)
def get_eda_overview(session_id: str) -> EdaOverviewResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.EDA)
    stage, active_df = session.active_dataframe()
    return compute_eda_overview(
        session_id=session.session_id,
        stage=stage,
        df=active_df,
        target_column=session.target_column,
    )


@router.post("/eda/analyze", response_model=AnalysisBuilderResponse)
def run_eda_analysis(
    session_id: str,
    payload: AnalysisBuilderRequest,
) -> AnalysisBuilderResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.EDA)
    _, active_df = session.active_dataframe()
    return run_interactive_analysis(
        session_id=session.session_id,
        df=active_df,
        req=payload,
    )


@router.post("/phases/eda/complete", response_model=ExperimentSessionResponse)
def complete_eda(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.get_session(session_id)
    stage, active_df = session.active_dataframe()
    session_manager.complete_phase(
        session,
        PhaseId.EDA,
        artifact={"analysed_rows": int(len(active_df))},
        reason=f"Completed Exploratory Data Analysis across {len(active_df)} {stage} observations.",
    )
    return session_manager.serialize_session(session)

