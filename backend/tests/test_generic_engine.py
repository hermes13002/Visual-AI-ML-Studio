"""End-to-end tests for the Generic Multi-Task ML Engine (Classification, Clustering, CSV Upload & Registry)."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_algorithm_registry_covers_all_three_modes() -> None:
    all_res = client.get("/api/algorithms")
    assert all_res.status_code == 200
    assert len(all_res.json()) == 13

    reg = client.get("/api/algorithms?task_type=regression").json()
    cls = client.get("/api/algorithms?task_type=classification").json()
    clu = client.get("/api/algorithms?task_type=clustering").json()
    assert len(reg) == 5
    assert len(cls) == 5
    assert len(clu) == 3


def test_customer_churn_classification_end_to_end() -> None:
    session = client.post(
        "/api/sessions",
        json={"experiment_id": "customer-churn-classification"},
    ).json()
    sid = session["session_id"]
    assert session["task_type"] == "classification"
    assert session["target_column"] == "churn"

    client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "standardize_categories"})
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_duplicates"})
    client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    eda_res = client.get(f"/api/sessions/{sid}/eda/overview")
    assert eda_res.status_code == 200
    client.post(f"/api/sessions/{sid}/phases/eda/complete")

    split_res = client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    assert split_res.status_code == 200
    client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete")

    # Fit LogisticRegression (requires auto-scaling)
    lr_res = client.post(
        f"/api/sessions/{sid}/model/train",
        json={"algorithm": "logistic_regression", "extra_params": {"C": 1.0, "max_iter": 500}},
    )
    assert lr_res.status_code == 200
    lr = lr_res.json()
    assert lr["task_type"] == "classification"
    assert lr["requires_scaling"] is True
    assert lr["primary_metric_value"] > 0.65
    assert len(lr["coefficients"]) > 0

    # Evaluate: confusion matrix + ROC curve
    eval_res = client.get(f"/api/sessions/{sid}/evaluation")
    assert eval_res.status_code == 200
    ev = eval_res.json()
    assert ev["confusion_matrix"] is not None
    assert len(ev["confusion_matrix"]["labels"]) == 2
    assert len(ev["roc_curve"]) >= 3
    assert ev["classification_test_metrics"]["roc_auc"] is not None

    client.post(f"/api/sessions/{sid}/phases/evaluation/complete")

    # Dynamic Live Inference schema + prediction
    schema = client.get(f"/api/sessions/{sid}/inference/schema").json()
    assert schema["task_type"] == "classification"
    defaults = {f["name"]: f["default"] for f in schema["fields"]}
    pred = client.post(
        f"/api/sessions/{sid}/inference/predict-dynamic",
        json={"features": defaults},
    ).json()
    assert pred["predicted_label"] in ("Yes", "No")
    assert abs(sum(p["probability"] for p in pred["class_probabilities"]) - 1.0) < 0.01


def test_customer_segmentation_clustering_end_to_end() -> None:
    session = client.post(
        "/api/sessions",
        json={"experiment_id": "customer-segmentation-clustering"},
    ).json()
    sid = session["session_id"]
    assert session["task_type"] == "clustering"
    assert session["target_column"] is None

    client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    client.post(f"/api/sessions/{sid}/cleaning/apply", json={"operation": "remove_duplicates"})
    client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    client.post(f"/api/sessions/{sid}/phases/eda/complete")
    client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete")

    km_res = client.post(
        f"/api/sessions/{sid}/model/train",
        json={"algorithm": "kmeans", "extra_params": {"n_clusters": 4, "random_state": 42}},
    )
    assert km_res.status_code == 200
    km = km_res.json()
    assert km["task_type"] == "clustering"
    assert km["cluster_count"] == 4
    assert km["silhouette_score"] is not None and km["silhouette_score"] > 0.25
    assert len(km["pca_points"]) > 50
    assert len(km["cluster_profiles"]) == 4

    client.post(f"/api/sessions/{sid}/phases/evaluation/complete")
    schema = client.get(f"/api/sessions/{sid}/inference/schema").json()
    defaults = {f["name"]: f["default"] for f in schema["fields"]}
    pred = client.post(
        f"/api/sessions/{sid}/inference/predict-dynamic",
        json={"features": defaults},
    ).json()
    assert pred["assigned_cluster"] in (0, 1, 2, 3)
    assert len(pred["centroid_distances"]) == 4


def test_csv_upload_config_switch_and_dynamic_inference() -> None:
    rows = ["hours_studied,attendance_pct,department,exam_score"]
    for i in range(40):
        hrs = 2 + (i % 10)
        att = 60 + (i % 8) * 5
        dept = "CS" if i % 2 == 0 else "Math"
        score = round(42 + hrs * 4.5 + att * 0.25 + (3.0 if dept == "CS" else 0.0), 1)
        rows.append(f"{hrs},{att},{dept},{score}")
    csv_text = "\n".join(rows)

    res = client.post(
        "/api/sessions/upload-csv",
        json={"filename": "student_scores.csv", "csv_content": csv_text},
    )
    assert res.status_code == 201
    session = res.json()
    sid = session["session_id"]
    assert session["is_custom_csv"] is True
    assert session["task_type"] == "regression"
    assert session["target_column"] == "exam_score"

    client.post(f"/api/sessions/{sid}/phases/data-understanding/complete")
    client.post(f"/api/sessions/{sid}/phases/data-cleaning/complete")
    client.post(f"/api/sessions/{sid}/phases/eda/complete")
    client.post(
        f"/api/sessions/{sid}/splitting/configure",
        json={"train_pct": 80, "test_pct": 20, "random_seed": 42, "shuffle": True},
    )
    client.post(f"/api/sessions/{sid}/phases/feature-engineering/complete")

    train_res = client.post(
        f"/api/sessions/{sid}/model/train",
        json={"algorithm": "gradient_boosting", "extra_params": {"n_estimators": 30, "learning_rate": 0.1, "max_depth": 3}},
    )
    assert train_res.status_code == 200
    assert train_res.json()["test_r2"] > 0.8

    client.post(f"/api/sessions/{sid}/phases/evaluation/complete")
    pred = client.post(
        f"/api/sessions/{sid}/inference/predict-dynamic",
        json={"features": {"hours_studied": 8, "attendance_pct": 90, "department": "CS"}},
    ).json()
    assert 85.0 <= pred["predicted_price"] <= 115.0


def test_digits_neural_network_lab_trains_real_mlp_and_records_epochs() -> None:
    res = client.get("/api/labs/digits-nn")
    assert res.status_code == 200
    body = res.json()
    assert body["architecture"] == [64, 32, 16, 10]
    assert body["parameter_count"] == 2778
    assert body["final_test_accuracy"] > 0.90
    assert len(body["history"]) == 45
    assert len(body["snapshots"]) >= 15
    assert len(body["samples"]) >= 10
    assert body["history"][-1]["train_loss"] < body["history"][0]["train_loss"]


