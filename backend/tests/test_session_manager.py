"""Tests for ExperimentSessionManager phase locking and downstream invalidation."""

import pytest

from app.core.exceptions import PhaseLockedError, SessionNotFoundError
from app.schemas.common import PhaseId, PhaseStatus
from app.services.experiment_catalog import HOUSE_PRICE_EXPERIMENT_ID
from app.services.session_manager import ExperimentSessionManager


def test_session_starts_with_only_phase_1_available() -> None:
    manager = ExperimentSessionManager()
    session = manager.create_session(HOUSE_PRICE_EXPERIMENT_ID)

    assert session.phase_statuses[PhaseId.DATA_UNDERSTANDING] == PhaseStatus.AVAILABLE
    assert session.phase_statuses[PhaseId.DATA_CLEANING] == PhaseStatus.LOCKED
    assert session.phase_statuses[PhaseId.MODEL_TRAINING] == PhaseStatus.LOCKED


def test_locked_phase_cannot_be_completed() -> None:
    manager = ExperimentSessionManager()
    session = manager.create_session(HOUSE_PRICE_EXPERIMENT_ID)

    with pytest.raises(PhaseLockedError) as exc_info:
        manager.complete_phase(session, PhaseId.DATA_CLEANING)

    assert exc_info.value.status_code == 409
    assert exc_info.value.details["required_phase"] == PhaseId.DATA_UNDERSTANDING.value


def test_modifying_upstream_phase_invalidates_all_downstream_state() -> None:
    manager = ExperimentSessionManager()
    session = manager.create_session(HOUSE_PRICE_EXPERIMENT_ID)

    # Progress through phases 1 -> 4
    manager.complete_phase(session, PhaseId.DATA_UNDERSTANDING, artifact={"ok": True})
    session.cleaned_df = session.raw_df.dropna().copy()
    manager.complete_phase(session, PhaseId.DATA_CLEANING, artifact={"dropped": 10})
    manager.complete_phase(session, PhaseId.EDA, artifact={"charts": 3})
    session.split_bundle = {"test_size": 0.2}
    manager.complete_phase(session, PhaseId.SPLITTING_PREPROCESSING, artifact={"split": True})

    assert session.phase_statuses[PhaseId.FEATURE_ENGINEERING] == PhaseStatus.AVAILABLE
    assert session.split_bundle is not None

    # Re-run phase 2 (Data Cleaning) -> must invalidate phases 3, 4, 5, ...
    invalidated = manager.complete_phase(
        session,
        PhaseId.DATA_CLEANING,
        artifact={"dropped": 20},
        reason="Updated cleaning strategy",
    )

    assert PhaseId.EDA in invalidated
    assert PhaseId.SPLITTING_PREPROCESSING in invalidated
    assert PhaseId.FEATURE_ENGINEERING in invalidated

    # Phase 3 becomes AVAILABLE again; Phase 4+ become LOCKED
    assert session.phase_statuses[PhaseId.DATA_CLEANING] == PhaseStatus.COMPLETED
    assert session.phase_statuses[PhaseId.EDA] == PhaseStatus.AVAILABLE
    assert session.phase_statuses[PhaseId.SPLITTING_PREPROCESSING] == PhaseStatus.LOCKED
    assert session.phase_statuses[PhaseId.FEATURE_ENGINEERING] == PhaseStatus.LOCKED

    # Downstream bundles and artifacts are cleared
    assert session.split_bundle is None
    assert PhaseId.EDA not in session.phase_artifacts
    assert PhaseId.SPLITTING_PREPROCESSING not in session.phase_artifacts


def test_reset_session_restores_initial_state() -> None:
    manager = ExperimentSessionManager()
    session = manager.create_session(HOUSE_PRICE_EXPERIMENT_ID)
    manager.complete_phase(session, PhaseId.DATA_UNDERSTANDING)
    session.cleaned_df = session.raw_df.dropna().copy()
    manager.complete_phase(session, PhaseId.DATA_CLEANING)

    reset = manager.reset_session(session.session_id)
    assert reset.phase_statuses[PhaseId.DATA_UNDERSTANDING] == PhaseStatus.AVAILABLE
    assert reset.phase_statuses[PhaseId.DATA_CLEANING] == PhaseStatus.LOCKED
    assert reset.cleaned_df is None
    assert len(reset.raw_df) == 600


def test_unknown_session_raises_not_found() -> None:
    manager = ExperimentSessionManager()
    with pytest.raises(SessionNotFoundError):
        manager.get_session("nonexistent")

