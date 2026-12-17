"""Milestone 6 QA tests: full reset recovery and independent concurrent session isolation."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.session_manager import session_manager

client = TestClient(app)


def _complete_full_workflow(sid: str) -> None:
    assert client.post(f"/api/sessions/{sid}/phases/data-understanding/complete").status_code == 200
    assert (
        client.post(
            f"/api/sessions/{sid}/cleaning/apply",
            json={"operation": "standardize_categories", "column": "location"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_duplicates"}
        ).status_code
        == 200
    )
    assert client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete").status_code == 200
    assert client.post(f"/api/sessions/{sid}/phases/eda/complete").status_code == 200
    assert (
        client.post(
            f"/api/sessions/{sid}/splitting/configure",
            json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/sessions/{sid}/features/add", json={"feature_name": "area_per_bedroom"}
        ).status_code
        == 200
    )
    assert (
        client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete").status_code == 200
    )
    assert (
        client.post(
            f"/api/sessions/{sid}/model/train",
            json={
                "max_depth": 4,
                "min_samples_split": 2,
                "min_samples_leaf": 1,
                "criterion": "squared_error",
                "random_state": 42,
            },
        ).status_code
        == 200
    )
    assert client.post(f"/api/sessions/{sid}/evaluation/save-current").status_code == 200
    assert client.post(f"/api/sessions/{sid}/phases/evaluation/complete").status_code == 200
    assert (
        client.post(
            f"/api/sessions/{sid}/inference/predict",
            json={
                "area_sqm": 140,
                "bedrooms": 3,
                "bathrooms": 2,
                "property_age": 12,
                "location": "Midtown",
                "distance_to_city_centre": 5.5,
            },
        ).status_code
        == 200
    )


def test_reset_restores_original_dataset_and_clears_all_downstream_state() -> None:
    sid = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    _complete_full_workflow(sid)

    # Confirm all 8 phases completed before reset
    before = client.get(f"/api/sessions/{sid}").json()
    assert all(p["status"] == "completed" for p in before["phases"])
    assert before["model_status"]["trained"] is True

    # Reset experiment
    reset_res = client.post(f"/api/sessions/{sid}/reset")
    assert reset_res.status_code == 200
    after = reset_res.json()

    assert after["phases"][0]["status"] == "available"
    assert all(p["status"] == "locked" for p in after["phases"][1:])
    assert after["dataset_status"]["stage"] == "raw"
    assert after["dataset_status"]["row_count"] == 600
    assert after["dataset_status"]["duplicate_row_count"] >= 10
    assert after["model_status"]["trained"] is False

    # Internal session bundles and saved runs are completely cleared
    session = session_manager.get_session(sid)
    assert session.cleaned_df is None
    assert len(session.cleaning_history) == 0
    assert session.split_bundle is None
    assert session.engineered_bundle is None
    assert session.trained_model is None
    assert len(session.saved_runs) == 0


def test_new_session_starts_independently_from_completed_session() -> None:
    sid_1 = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    _complete_full_workflow(sid_1)

    sid_2 = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    assert sid_1 != sid_2

    s2 = client.get(f"/api/sessions/{sid_2}").json()
    assert s2["phases"][0]["status"] == "available"
    assert all(p["status"] == "locked" for p in s2["phases"][1:])
    assert s2["dataset_status"]["stage"] == "raw"
    assert s2["dataset_status"]["row_count"] == 600
    assert s2["model_status"]["trained"] is False


def test_completing_cleaning_with_zero_operations_keeps_raw_stage() -> None:
    sid = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    comp = client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    assert comp.status_code == 200
    assert comp.json()["dataset_status"]["stage"] == "raw"


