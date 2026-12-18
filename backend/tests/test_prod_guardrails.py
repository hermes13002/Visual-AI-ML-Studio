"""Tests for production memory, O(n^2), caching, and rate-limit guardrails."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.exceptions import SessionNotFoundError
from app.main import app
from app.schemas.cleaning_eda import CleaningOperationRequest
from app.schemas.common import PhaseId
from app.services.session_manager import ExperimentSessionManager


def test_session_lru_eviction_and_ttl_expiry() -> None:
    mgr = ExperimentSessionManager(max_sessions=2, session_ttl_minutes=30)
    s1 = mgr.create_session("house-price-decision-tree")
    s2 = mgr.create_session("house-price-decision-tree")

    # Touch s1 so s2 becomes the least-recently-used session
    s1.updated_at = s2.updated_at + timedelta(seconds=5)
    s3 = mgr.create_session("house-price-decision-tree")

    assert s1.session_id in mgr._sessions
    assert s3.session_id in mgr._sessions
    assert s2.session_id not in mgr._sessions

    # Force s1 to be expired past TTL
    s1.updated_at = s1.updated_at - timedelta(minutes=45)
    with pytest.raises(SessionNotFoundError):
        mgr.get_session(s1.session_id)


def test_cleaning_snapshots_capped() -> None:
    mgr = ExperimentSessionManager(max_cleaning_snapshots=2)
    s = mgr.create_session("house-price-decision-tree")
    mgr.complete_phase(s, PhaseId.DATA_UNDERSTANDING)

    for _ in range(4):
        mgr.apply_cleaning_step(s, CleaningOperationRequest(operation="remove_duplicates"))

    assert len(s.cleaning_history) == 4
    assert len(s.cleaning_snapshots) == 2


def test_digits_nn_cache_control_header() -> None:
    client = TestClient(app)
    resp = client.get("/api/labs/digits-nn")
    assert resp.status_code == 200
    assert "max-age=86400" in resp.headers.get("cache-control", "")

