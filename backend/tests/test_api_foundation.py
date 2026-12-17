"""API tests for foundation endpoints."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"


def test_experiment_catalog_endpoint() -> None:
    response = client.get("/api/experiments")
    assert response.status_code == 200
    experiments = response.json()
    assert len(experiments) == 1
    exp = experiments[0]
    assert exp["id"] == "house-price-decision-tree"
    assert exp["dataset"]["is_synthetic"] is True
    assert exp["dataset"]["record_count"] == 600


def test_session_lifecycle_and_raw_dataset_preview() -> None:
    create_res = client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"})
    assert create_res.status_code == 201
    session = create_res.json()
    session_id = session["session_id"]

    assert session["current_phase"] == "data_understanding"
    assert len(session["phases"]) == 8
    assert session["phases"][0]["status"] == "available"
    assert session["phases"][1]["status"] == "locked"
    assert session["dataset_status"]["row_count"] == 600
    assert session["model_status"]["trained"] is False

    # Fetch raw dataset preview
    preview_res = client.get(f"/api/sessions/{session_id}/dataset/raw?limit=15")
    assert preview_res.status_code == 200
    preview = preview_res.json()
    assert preview["is_synthetic"] is True
    assert preview["total_rows"] == 600
    assert len(preview["preview_rows"]) == 15
    assert len(preview["columns"]) == 7

    # Reset session
    reset_res = client.post(f"/api/sessions/{session_id}/reset")
    assert reset_res.status_code == 200
    assert reset_res.json()["recent_events"][0]["event_type"] == "session_reset"


def test_unknown_session_returns_structured_404() -> None:
    response = client.get("/api/sessions/does-not-exist")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "session_not_found"

