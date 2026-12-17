"""Tests for multi-algorithm support (Linear/Ridge & Random Forest alongside Decision Tree)."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _advance_to_model_training() -> str:
    session_id = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    client.post(f"/api/sessions/{session_id}/phases/data-understanding/complete")
    client.post(
        f"/api/sessions/{session_id}/cleaning/apply",
        json={"operation": "standardize_categories", "column": "location"},
    )
    client.post(f"/api/sessions/{session_id}/cleaning/apply", json={"operation": "remove_duplicates"})
    client.post(f"/api/sessions/{session_id}/cleaning/apply", json={"operation": "remove_domain_anomalies"})
    client.post(f"/api/sessions/{session_id}/phases/data-cleaning/complete")
    client.post(f"/api/sessions/{session_id}/phases/eda/complete")
    client.post(
        f"/api/sessions/{session_id}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    client.post(f"/api/sessions/{session_id}/phases/feature-engineering/complete")
    return session_id


def test_linear_and_ridge_training_and_additive_inference() -> None:
    session_id = _advance_to_model_training()

    # Train OLS LinearRegression
    res_ols = client.post(
        f"/api/sessions/{session_id}/model/train",
        json={"algorithm": "linear_regression", "alpha": 0.0, "fit_intercept": True, "random_state": 42},
    )
    assert res_ols.status_code == 200
    ols = res_ols.json()
    assert ols["algorithm"] == "linear_regression"
    assert ols["algorithm_label"] == "LinearRegression"
    assert ols["intercept"] is not None
    assert len(ols["coefficients"]) > 0
    assert ols["nodes"] == []
    assert ols["test_r2"] > 0.5

    # Decision path endpoint should cleanly return 422 for linear models
    path_res = client.get(f"/api/sessions/{session_id}/model/decision-path?dataset=test&row_index=0")
    assert path_res.status_code == 422

    # Train Ridge (alpha=10.0)
    res_ridge = client.post(
        f"/api/sessions/{session_id}/model/train",
        json={"algorithm": "linear_regression", "alpha": 10.0, "fit_intercept": True, "random_state": 42},
    )
    assert res_ridge.status_code == 200
    ridge = res_ridge.json()
    assert ridge["algorithm_label"] == "Ridge (α=10)"

    # Complete Phase 7 and test Live Inference additive breakdown
    client.post(f"/api/sessions/{session_id}/phases/evaluation/complete")
    inf_res = client.post(
        f"/api/sessions/{session_id}/inference/predict",
        json={
            "area_sqm": 160,
            "bedrooms": 3,
            "bathrooms": 2,
            "property_age": 12,
            "location": "Midtown",
            "distance_to_city_centre": 6.0,
        },
    )
    assert inf_res.status_code == 200
    inf = inf_res.json()
    assert inf["algorithm"] == "linear_regression"
    assert inf["linear_intercept"] is not None
    assert len(inf["linear_contributions"]) > 0
    reconstructed = inf["linear_intercept"] + sum(c["contribution"] for c in inf["linear_contributions"])
    assert abs(reconstructed - inf["predicted_price"]) < 5.0


def test_random_forest_member_tree_inspection_and_cross_algorithm_comparison() -> None:
    session_id = _advance_to_model_training()

    # Train Random Forest
    rf_res = client.post(
        f"/api/sessions/{session_id}/model/train",
        json={
            "algorithm": "random_forest",
            "n_estimators": 15,
            "max_depth": 5,
            "min_samples_split": 2,
            "min_samples_leaf": 1,
            "criterion": "squared_error",
            "random_state": 42,
        },
    )
    assert rf_res.status_code == 200
    rf = rf_res.json()
    assert rf["algorithm"] == "random_forest"
    assert rf["n_estimators"] == 15
    assert len(rf["nodes"]) > 0
    assert rf["test_r2"] > 0.6

    # Inspect member tree #3
    member_res = client.get(f"/api/sessions/{session_id}/model/forest-tree?tree_index=3")
    assert member_res.status_code == 200
    member = member_res.json()
    assert member["tree_index"] == 3
    assert member["total_trees"] == 15
    assert len(member["nodes"]) == member["node_count"]

    # Phase 7: Save RF, compare against Decision Tree and Ridge, then activate Ridge
    client.post(f"/api/sessions/{session_id}/evaluation/save-current")
    cmp_dt = client.post(
        f"/api/sessions/{session_id}/evaluation/compare",
        json={
            "label": "Depth-4 Tree",
            "parameters": {"algorithm": "decision_tree", "max_depth": 4, "random_state": 42},
        },
    )
    assert cmp_dt.status_code == 200
    cmp_lr = client.post(
        f"/api/sessions/{session_id}/evaluation/compare",
        json={
            "label": "Ridge α=5",
            "parameters": {"algorithm": "linear_regression", "alpha": 5.0, "random_state": 42},
        },
    )
    assert cmp_lr.status_code == 200
    runs = cmp_lr.json()["saved_runs"]
    assert len(runs) == 3
    assert {r["algorithm"] for r in runs} == {"random_forest", "decision_tree", "linear_regression"}

    # Complete Phase 7 and verify Random Forest live inference spread
    client.post(f"/api/sessions/{session_id}/phases/evaluation/complete")
    inf_res = client.post(
        f"/api/sessions/{session_id}/inference/predict",
        json={
            "area_sqm": 180,
            "bedrooms": 4,
            "bathrooms": 3,
            "property_age": 5,
            "location": "Waterfront",
            "distance_to_city_centre": 4.2,
        },
    )
    assert inf_res.status_code == 200
    inf = inf_res.json()
    assert inf["algorithm"] == "random_forest"
    assert inf["forest_tree_count"] == 15
    assert inf["forest_prediction_min"] <= inf["predicted_price"] <= inf["forest_prediction_max"]
    assert len(inf["steps"]) > 0
    assert len(inf["tree_nodes"]) > 0
