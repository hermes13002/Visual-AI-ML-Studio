"""End-to-end tests for Milestone 5: Model Evaluation, Hyperparameter Comparison, and Live Inference."""

import math
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_evaluation_and_inference_reject_when_no_model_trained() -> None:
    sid = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )

    eval_res = client.get(f"/api/sessions/{sid}/evaluation")
    assert eval_res.status_code == 409

    inf_res = client.post(
        f"/api/sessions/{sid}/inference/predict",
        json={
            "area_sqm": 120,
            "bedrooms": 3,
            "bathrooms": 2,
            "property_age": 10,
            "location": "Midtown",
            "distance_to_city_centre": 5.0,
        },
    )
    assert inf_res.status_code == 409


def test_full_end_to_end_training_evaluation_comparison_and_inference() -> None:
    # Phase 1: Session & Data Understanding
    sid = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    assert client.post(f"/api/sessions/{sid}/phases/data-understanding/complete").status_code == 200

    # Phase 2: Data Cleaning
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
    assert (
        client.post(
            f"/api/sessions/{sid}/cleaning/apply",
            json={"operation": "handle_outliers", "column": "price", "outlier_strategy": "cap"},
        ).status_code
        == 200
    )
    assert client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete").status_code == 200

    # Phase 3: EDA
    assert client.post(f"/api/sessions/{sid}/phases/eda/complete").status_code == 200

    # Phase 4: Splitting & Preprocessing
    split_res = client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    assert split_res.status_code == 200

    # Phase 5: Feature Engineering (add area_per_bedroom)
    assert (
        client.post(
            f"/api/sessions/{sid}/features/add",
            json={"feature_name": "area_per_bedroom"},
        ).status_code
        == 200
    )
    assert (
        client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete").status_code == 200
    )

    # Phase 6: Train DecisionTreeRegressor
    train_res = client.post(
        f"/api/sessions/{sid}/model/train",
        json={
            "max_depth": 4,
            "min_samples_split": 2,
            "min_samples_leaf": 1,
            "criterion": "squared_error",
            "random_state": 42,
        },
    )
    assert train_res.status_code == 200

    # Phase 7: Evaluation metrics & charts
    eval_res = client.get(f"/api/sessions/{sid}/evaluation")
    assert eval_res.status_code == 200
    ev = eval_res.json()

    # Verify RMSE == sqrt(MSE) for both train and test
    assert math.isclose(ev["train_metrics"]["rmse"], math.sqrt(ev["train_metrics"]["mse"]), rel_tol=1e-3)
    assert math.isclose(ev["test_metrics"]["rmse"], math.sqrt(ev["test_metrics"]["mse"]), rel_tol=1e-3)
    assert len(ev["actual_vs_predicted"]) == split_res.json()["test_rows"]
    assert sum(b["count"] for b in ev["residual_histogram"]) == split_res.json()["test_rows"]

    # Hyperparameter Comparison: save current + compare deeper tree + activate + delete
    s1 = client.post(f"/api/sessions/{sid}/evaluation/save-current?label=Baseline-D4").json()
    assert len(s1["saved_runs"]) == 1
    assert s1["saved_runs"][0]["is_active"] is True

    s2 = client.post(
        f"/api/sessions/{sid}/evaluation/compare",
        json={
            "label": "Deeper-D7",
            "parameters": {
                "max_depth": 7,
                "min_samples_split": 4,
                "min_samples_leaf": 2,
                "criterion": "squared_error",
                "random_state": 42,
            },
            "activate": False,
        },
    ).json()
    assert len(s2["saved_runs"]) == 2
    deeper_run = next(r for r in s2["saved_runs"] if r["label"] == "Deeper-D7")
    assert deeper_run["tree_depth"] > s2["saved_runs"][0]["tree_depth"]
    assert deeper_run["train_metrics"]["r2"] > s2["saved_runs"][0]["train_metrics"]["r2"]

    # Activate Deeper-D7
    act = client.post(
        f"/api/sessions/{sid}/evaluation/compare/{deeper_run['run_id']}/activate"
    ).json()
    assert act["tree_depth"] == deeper_run["tree_depth"]

    # Delete Baseline-D4
    baseline_id = s1["saved_runs"][0]["run_id"]
    after_del = client.delete(f"/api/sessions/{sid}/evaluation/compare/{baseline_id}").json()
    assert len(after_del["saved_runs"]) == 1

    # Complete Phase 7 -> unlocks Phase 8 Live Inference
    comp7 = client.post(f"/api/sessions/{sid}/phases/evaluation/complete")
    assert comp7.status_code == 200
    assert comp7.json()["phases"][7]["status"] == "available"

    # Phase 8: Live Inference with two distinct properties
    pred_small = client.post(
        f"/api/sessions/{sid}/inference/predict",
        json={
            "area_sqm": 65,
            "bedrooms": 1,
            "bathrooms": 1,
            "property_age": 40,
            "location": "Rural",
            "distance_to_city_centre": 30.0,
        },
    )
    assert pred_small.status_code == 200
    p1 = pred_small.json()

    pred_large = client.post(
        f"/api/sessions/{sid}/inference/predict",
        json={
            "area_sqm": 240,
            "bedrooms": 4,
            "bathrooms": 3,
            "property_age": 2,
            "location": "Waterfront",
            "distance_to_city_centre": 3.5,
        },
    )
    assert pred_large.status_code == 200
    p2 = pred_large.json()

    # Recomputed predictions differ substantially and match leaf predictions exactly
    assert p2["predicted_price"] > p1["predicted_price"]
    assert math.isclose(p1["predicted_price"], p1["leaf_prediction"], abs_tol=0.05)
    assert math.isclose(p2["predicted_price"], p2["leaf_prediction"], abs_tol=0.05)
    assert p1["node_ids"][0] == 0 and p1["node_ids"][-1] == p1["final_leaf_node_id"]
    assert math.isclose(p2["derived_features_computed"]["area_per_bedroom"], 60.0)

    # All 8 phases are now completed!
    assert all(p["status"] == "completed" for p in p2["session"]["phases"])

