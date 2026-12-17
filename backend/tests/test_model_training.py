"""Tests for Milestone 4: DecisionTreeRegressor training, exact tree extraction, and decision path."""

import math
from fastapi.testclient import TestClient

from app.main import app
from app.services.session_manager import session_manager

client = TestClient(app)


def _create_session_at_training(add_derived: bool = False) -> str:
    sid = str(
        client.post("/api/sessions", json={"experiment_id": "house-price-decision-tree"}).json()[
            "session_id"
        ]
    )
    client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    client.post(
        f"/api/sessions/{sid}/cleaning/apply",
        json={"operation": "standardize_categories", "column": "location"},
    )
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_duplicates"})
    client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    client.post(f"/api/sessions/{sid}/phases/eda/complete")
    client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    if add_derived:
        client.post(
            f"/api/sessions/{sid}/features/add",
            json={"feature_name": "area_per_bedroom"},
        )
    client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete")
    return sid


def test_extracted_tree_matches_fitted_sklearn_estimator_exactly() -> None:
    sid = _create_session_at_training(add_derived=True)

    train_res = client.post(
        f"/api/sessions/{sid}/model/train",
        json={
            "max_depth": 4,
            "min_samples_split": 4,
            "min_samples_leaf": 2,
            "criterion": "squared_error",
            "random_state": 42,
        },
    )
    assert train_res.status_code == 200
    body = train_res.json()

    assert body["trained"] is True
    assert body["training_duration_ms"] >= 0.0
    assert "area_per_bedroom" in body["encoded_feature_names"]

    # Inspect the actual fitted sklearn Pipeline stored in the session
    session = session_manager.get_session(sid)
    assert session.trained_model is not None
    pipeline = session.trained_model["pipeline"]
    regressor = pipeline.named_steps["regressor"]
    tree = regressor.tree_
    feature_names = list(pipeline.named_steps["preprocessor"].get_feature_names_out())

    assert body["tree_depth"] == int(regressor.get_depth())
    assert body["node_count"] == int(tree.node_count)
    assert body["leaf_count"] == int(regressor.get_n_leaves())
    assert len(body["nodes"]) == int(tree.node_count)

    # Verify every single extracted node matches sklearn's internal tree_ arrays
    leaf_sample_sum = 0
    for node in body["nodes"]:
        nid = node["node_id"]
        assert node["samples"] == int(tree.n_node_samples[nid])
        assert math.isclose(node["predicted_value"], float(tree.value[nid].ravel()[0]), abs_tol=0.05)

        if node["is_leaf"]:
            assert int(tree.children_left[nid]) == -1
            assert int(tree.children_right[nid]) == -1
            assert node["feature_name"] is None
            assert node["threshold"] is None
            leaf_sample_sum += node["samples"]
        else:
            assert node["left_child_id"] == int(tree.children_left[nid])
            assert node["right_child_id"] == int(tree.children_right[nid])
            expected_feat = feature_names[int(tree.feature[nid])]
            assert node["feature_name"] == expected_feat
            assert math.isclose(node["threshold"], float(tree.threshold[nid]), abs_tol=1e-3)

    # Root samples and sum of leaf samples must equal training_samples
    assert body["nodes"][0]["samples"] == body["training_samples"]
    assert leaf_sample_sum == body["training_samples"]

    # Feature importances must sum to ~1.0
    imp_sum = sum(item["importance"] for item in body["feature_importances"])
    assert math.isclose(imp_sum, 1.0, abs_tol=1e-2)


def test_retraining_updates_tree_and_decision_path_matches_prediction() -> None:
    sid = _create_session_at_training(add_derived=False)

    # Train shallow tree (max_depth=2)
    shallow = client.post(
        f"/api/sessions/{sid}/model/train",
        json={
            "max_depth": 2,
            "min_samples_split": 2,
            "min_samples_leaf": 1,
            "criterion": "squared_error",
            "random_state": 42,
        },
    ).json()
    assert shallow["tree_depth"] <= 2

    # Retrain deeper tree (max_depth=6)
    deep = client.post(
        f"/api/sessions/{sid}/model/train",
        json={
            "max_depth": 6,
            "min_samples_split": 2,
            "min_samples_leaf": 1,
            "criterion": "squared_error",
            "random_state": 42,
        },
    ).json()
    assert deep["tree_depth"] > shallow["tree_depth"]
    assert deep["node_count"] > shallow["node_count"]

    # Trace real test observation #0 through the newly fitted tree
    path_res = client.get(f"/api/sessions/{sid}/model/decision-path?dataset=test&row_index=0")
    assert path_res.status_code == 200
    path = path_res.json()

    assert path["node_ids"][0] == 0  # Always starts at root
    assert path["steps"][-1]["is_leaf"] is True
    assert math.isclose(
        path["steps"][-1]["predicted_value"], path["predicted_price"], abs_tol=0.05
    )
    assert math.isclose(
        path["actual_price"] - path["predicted_price"], path["residual"], abs_tol=0.05
    )

