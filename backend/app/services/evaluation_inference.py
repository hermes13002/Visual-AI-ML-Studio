"""Multi-task model evaluation (Regression, Classification, Clustering), comparison & dynamic inference."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
    root_mean_squared_error,
)
from sklearn.pipeline import Pipeline

from app.schemas.evaluation_inference import (
    ActualPredictedPoint,
    CentroidDistanceItem,
    ClassProbabilityItem,
    ClassificationMetricSet,
    ClusteringMetricSet,
    ConfusionMatrixData,
    LinearContributionItem,
    LiveInferenceRequest,
    RegressionMetricSet,
    RocPoint,
    SavedComparisonRun,
)
from app.schemas.model_training import DecisionPathStep, TreeNodeData
from app.schemas.profiling import HistogramBin
from app.services.splitting_features import apply_derived_features_to_frame


def _safe_float(val: float, digits: int = 2) -> float:
    if math.isnan(val) or math.isinf(val):
        return 0.0
    return round(float(val), digits)


def compute_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> RegressionMetricSet:
    return RegressionMetricSet(
        mae=_safe_float(float(mean_absolute_error(y_true, y_pred)), 2),
        mse=_safe_float(float(mean_squared_error(y_true, y_pred)), 2),
        rmse=_safe_float(float(root_mean_squared_error(y_true, y_pred)), 2),
        r2=_safe_float(float(r2_score(y_true, y_pred)), 4),
    )


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_proba: np.ndarray | None = None,
    labels: list[str] | None = None,
) -> ClassificationMetricSet:
    avg = "binary" if (labels and len(labels) == 2) else "weighted"
    pos_label = labels[1] if (labels and len(labels) == 2) else 1
    try:
        prec = float(precision_score(y_true, y_pred, average=avg, pos_label=pos_label, zero_division=0))
        rec = float(recall_score(y_true, y_pred, average=avg, pos_label=pos_label, zero_division=0))
        f1 = float(f1_score(y_true, y_pred, average=avg, pos_label=pos_label, zero_division=0))
    except Exception:
        prec = float(precision_score(y_true, y_pred, average="weighted", zero_division=0))
        rec = float(recall_score(y_true, y_pred, average="weighted", zero_division=0))
        f1 = float(f1_score(y_true, y_pred, average="weighted", zero_division=0))

    auc_val: float | None = None
    if y_proba is not None and labels and len(labels) == 2:
        try:
            y_bin = (np.asarray(y_true) == labels[1]).astype(int)
            if len(set(y_bin)) == 2:
                auc_val = _safe_float(float(roc_auc_score(y_bin, y_proba[:, 1])), 4)
        except Exception:
            auc_val = None

    return ClassificationMetricSet(
        accuracy=_safe_float(float(accuracy_score(y_true, y_pred)), 4),
        precision=_safe_float(prec, 4),
        recall=_safe_float(rec, 4),
        f1=_safe_float(f1, 4),
        roc_auc=auc_val,
    )


def build_evaluation_payload(
    *,
    trained_bundle: dict[str, Any],
    engineered_bundle: dict[str, Any],
) -> dict[str, Any]:
    """Compute task-appropriate evaluation metrics, confusion matrix / ROC, or clustering diagnostics."""
    task_type = trained_bundle.get("task_type", "regression")
    algorithm = trained_bundle.get("algorithm", "decision_tree")

    if task_type == "classification":
        y_train = np.asarray(engineered_bundle["y_train"], dtype=object)
        y_test = np.asarray(engineered_bundle["y_test"], dtype=object)
        y_train_pred = np.asarray(trained_bundle["y_train_pred"], dtype=object)
        y_test_pred = np.asarray(trained_bundle["y_test_pred"], dtype=object)
        y_test_proba = trained_bundle.get("y_test_proba")
        labels = trained_bundle.get("class_labels") or sorted(set(y_train.tolist()))

        cls_train = compute_classification_metrics(y_train, y_train_pred, labels=labels)
        cls_test = compute_classification_metrics(y_test, y_test_pred, y_proba=y_test_proba, labels=labels)
        gap = round(cls_train.accuracy - cls_test.accuracy, 4)

        if gap > 0.12:
            fit_diagnosis = (
                f"Overfitting signal: Train Accuracy ({cls_train.accuracy * 100:.1f}%) exceeds Test "
                f"Accuracy ({cls_test.accuracy * 100:.1f}%) by {gap * 100:.1f} pp. Try stronger regularization or shallower trees."
            )
        elif cls_test.accuracy < 0.60:
            fit_diagnosis = (
                f"Underfitting signal: Test Accuracy is {cls_test.accuracy * 100:.1f}%. Try a more expressive model or feature engineering."
            )
        else:
            fit_diagnosis = (
                f"Balanced generalisation: Train Accuracy ({cls_train.accuracy * 100:.1f}%) and Test "
                f"Accuracy ({cls_test.accuracy * 100:.1f}%) align closely (F1={cls_test.f1:.3f})."
            )

        cm_raw = confusion_matrix(y_test, y_test_pred, labels=labels)
        cm = ConfusionMatrixData(
            labels=[str(l) for l in labels],
            matrix=[[int(v) for v in row] for row in cm_raw.tolist()],
        )

        roc_points: list[RocPoint] = []
        if y_test_proba is not None and len(labels) == 2:
            try:
                y_bin = (y_test == labels[1]).astype(int)
                if len(set(y_bin)) == 2:
                    fpr, tpr, _ = roc_curve(y_bin, y_test_proba[:, 1])
                    step = max(1, len(fpr) // 35)
                    for i in range(0, len(fpr), step):
                        roc_points.append(RocPoint(fpr=round(float(fpr[i]), 3), tpr=round(float(tpr[i]), 3)))
                    if roc_points[-1].fpr != 1.0 or roc_points[-1].tpr != 1.0:
                        roc_points.append(RocPoint(fpr=1.0, tpr=1.0))
            except Exception:
                roc_points = []

        return {
            "train_metrics": RegressionMetricSet(r2=cls_train.accuracy),
            "test_metrics": RegressionMetricSet(r2=cls_test.accuracy),
            "r2_gap": gap,
            "fit_diagnosis": fit_diagnosis,
            "actual_vs_predicted": [],
            "residual_histogram": [],
            "largest_errors": [],
            "classification_train_metrics": cls_train,
            "classification_test_metrics": cls_test,
            "confusion_matrix": cm,
            "roc_curve": roc_points,
            "clustering_metrics": None,
            "pca_points": [],
            "cluster_profiles": [],
        }

    if task_type == "clustering":
        labels_train = np.asarray(trained_bundle["y_train_pred"], dtype=int)
        noise_count = int((labels_train == -1).sum())
        sil = trained_bundle.get("silhouette_score")
        db = trained_bundle.get("davies_bouldin_score")
        n_cl = trained_bundle.get("cluster_count") or 0

        if sil is None or n_cl < 2:
            fit_diagnosis = (
                f"Only {n_cl} cluster(s) found (noise={noise_count}). Adjust n_clusters or DBSCAN eps/min_samples to separate segments."
            )
        elif sil >= 0.45:
            fit_diagnosis = (
                f"Strong cluster separation: Silhouette={sil:.3f}, Davies-Bouldin={db:.3f} across {n_cl} clusters."
            )
        elif sil >= 0.25:
            fit_diagnosis = (
                f"Moderate cluster structure: Silhouette={sil:.3f} across {n_cl} clusters. Compare different K values or algorithms below."
            )
        else:
            fit_diagnosis = (
                f"Weak cluster separation (Silhouette={sil:.3f}). Try adjusting K, eps, or comparing K-Means vs Agglomerative."
            )

        c_metrics = ClusteringMetricSet(
            silhouette=sil,
            davies_bouldin=db,
            inertia=trained_bundle.get("inertia"),
            n_clusters=n_cl,
            noise_count=noise_count,
        )
        return {
            "train_metrics": RegressionMetricSet(r2=sil or 0.0),
            "test_metrics": RegressionMetricSet(r2=sil or 0.0),
            "r2_gap": 0.0,
            "fit_diagnosis": fit_diagnosis,
            "actual_vs_predicted": [],
            "residual_histogram": [],
            "largest_errors": [],
            "classification_train_metrics": None,
            "classification_test_metrics": None,
            "confusion_matrix": None,
            "roc_curve": [],
            "clustering_metrics": c_metrics,
            "pca_points": trained_bundle.get("pca_points", []),
            "cluster_profiles": trained_bundle.get("cluster_profiles", []),
        }

    # Regression
    y_train = np.asarray(engineered_bundle["y_train"], dtype=float)
    y_test = np.asarray(engineered_bundle["y_test"], dtype=float)
    y_train_pred = np.asarray(trained_bundle["y_train_pred"], dtype=float)
    y_test_pred = np.asarray(trained_bundle["y_test_pred"], dtype=float)

    train_metrics = compute_regression_metrics(y_train, y_train_pred)
    test_metrics = compute_regression_metrics(y_test, y_test_pred)

    r2_gap = round(train_metrics.r2 - test_metrics.r2, 4)
    if r2_gap > 0.15:
        if algorithm == "linear_regression":
            advice = "Try adding Ridge L2 regularization (alpha > 0) or removing collinear features."
        else:
            advice = "Try lowering max_depth, increasing min_samples_leaf, or comparing with Random Forest."
        fit_diagnosis = (
            f"Overfitting signal detected: Train R² ({train_metrics.r2:.3f}) exceeds Test R² "
            f"({test_metrics.r2:.3f}) by {r2_gap:.3f}. {advice}"
        )
    elif test_metrics.r2 < 0.50:
        if algorithm == "linear_regression":
            advice = "Try removing outliers in Phase 2 or switching to Decision Tree / Random Forest."
        else:
            advice = "Try increasing max_depth or adding engineered ratio features."
        fit_diagnosis = f"Underfitting signal: Test R² is {test_metrics.r2:.3f}. {advice}"
    else:
        fit_diagnosis = (
            f"Balanced generalisation: Train R² ({train_metrics.r2:.3f}) and Test R² "
            f"({test_metrics.r2:.3f}) align closely (gap {r2_gap:+.3f})."
        )

    points: list[ActualPredictedPoint] = []
    residuals = y_test - y_test_pred
    for i in range(len(y_test)):
        actual = round(float(y_test[i]), 2)
        pred = round(float(y_test_pred[i]), 2)
        res = round(float(residuals[i]), 2)
        points.append(
            ActualPredictedPoint(
                row_index=i + 1,
                actual=actual,
                predicted=pred,
                residual=res,
                abs_error=round(abs(res), 2),
            )
        )

    n_bins = min(12, max(5, int(len(residuals) / 8) if len(residuals) >= 10 else 5))
    counts, edges = np.histogram(residuals, bins=n_bins)
    residual_hist = [
        HistogramBin(
            bin_label=f"{edges[i] / 1000:+.0f}k–{edges[i + 1] / 1000:+.0f}k"
            if abs(edges[-1] - edges[0]) > 2000
            else f"{edges[i]:+.1f}–{edges[i + 1]:+.1f}",
            bin_start=round(float(edges[i]), 2),
            bin_end=round(float(edges[i + 1]), 2),
            count=int(counts[i]),
        )
        for i in range(len(counts))
    ]

    largest_errors = sorted(points, key=lambda p: p.abs_error, reverse=True)[:15]

    return {
        "train_metrics": train_metrics,
        "test_metrics": test_metrics,
        "r2_gap": r2_gap,
        "fit_diagnosis": fit_diagnosis,
        "actual_vs_predicted": points,
        "residual_histogram": residual_hist,
        "largest_errors": largest_errors,
        "classification_train_metrics": None,
        "classification_test_metrics": None,
        "confusion_matrix": None,
        "roc_curve": [],
        "clustering_metrics": None,
        "pca_points": [],
        "cluster_profiles": [],
    }


def make_comparison_run(
    *,
    trained_bundle: dict[str, Any],
    engineered_bundle: dict[str, Any],
    label: str | None = None,
    is_active: bool = False,
) -> SavedComparisonRun:
    """Create a SavedComparisonRun record for any task mode and algorithm."""
    task_type = trained_bundle.get("task_type", "regression")
    params = trained_bundle["hyperparameters"]
    algorithm = trained_bundle.get("algorithm", params.algorithm)
    algorithm_label = trained_bundle.get("algorithm_label", "DecisionTreeRegressor")

    if task_type == "regression":
        y_train = np.asarray(engineered_bundle["y_train"], dtype=float)
        y_test = np.asarray(engineered_bundle["y_test"], dtype=float)
        train_metrics = compute_regression_metrics(y_train, trained_bundle["y_train_pred"])
        test_metrics = compute_regression_metrics(y_test, trained_bundle["y_test_pred"])
        train_primary = train_metrics.r2
        test_primary = test_metrics.r2
    else:
        train_primary = float(trained_bundle.get("train_primary_metric") or 0.0)
        test_primary = float(trained_bundle.get("primary_metric_value") or 0.0)
        train_metrics = RegressionMetricSet(r2=train_primary)
        test_metrics = RegressionMetricSet(r2=test_primary)

    auto_label = algorithm_label
    return SavedComparisonRun(
        run_id=uuid4().hex[:8],
        label=(label or auto_label).strip(),
        task_type=task_type,
        algorithm=algorithm,
        algorithm_label=algorithm_label,
        created_at=datetime.now(timezone.utc),
        parameters=params,
        primary_metric_name=trained_bundle.get("primary_metric_name", "Test R²"),
        train_primary_metric=train_primary,
        test_primary_metric=test_primary,
        train_metrics=train_metrics,
        test_metrics=test_metrics,
        tree_depth=trained_bundle["tree_depth"],
        node_count=trained_bundle["node_count"],
        leaf_count=trained_bundle["leaf_count"],
        training_duration_ms=trained_bundle["training_duration_ms"],
        is_active=is_active,
    )


def _trace_single_tree(
    *,
    tree_estimator: Any,
    X_enc: np.ndarray,
    encoded_names: list[str],
    nodes_list: list[TreeNodeData],
) -> tuple[list[int], list[DecisionPathStep], TreeNodeData]:
    nodes_by_id: dict[int, TreeNodeData] = {n.node_id: n for n in nodes_list}
    indicator = tree_estimator.decision_path(X_enc)
    visited_ids = [int(i) for i in indicator.indices]

    steps: list[DecisionPathStep] = []
    for pos, nid in enumerate(visited_ids):
        node = nodes_by_id[nid]
        if node.is_leaf:
            rule = (
                f"Reached Leaf #{nid}: class {node.predicted_label} ({node.predicted_value:.1f}%, n={node.samples})"
                if node.predicted_label is not None
                else f"Reached Leaf #{nid}: predicted ${node.predicted_value:,.0f} (n={node.samples})"
            )
            steps.append(
                DecisionPathStep(
                    node_id=nid,
                    depth=node.depth,
                    is_leaf=True,
                    direction="leaf",
                    rule_text=rule,
                    predicted_value=node.predicted_value,
                    samples=node.samples,
                )
            )
        else:
            assert node.feature_name is not None and node.threshold is not None
            feat_idx = encoded_names.index(node.feature_name)
            obs_val = round(float(X_enc[0, feat_idx]), 4)
            next_id = visited_ids[pos + 1] if pos + 1 < len(visited_ids) else None
            direction = "left" if next_id == node.left_child_id else "right"
            cmp_symbol = "<=" if direction == "left" else ">"
            steps.append(
                DecisionPathStep(
                    node_id=nid,
                    depth=node.depth,
                    is_leaf=False,
                    feature_name=node.feature_name,
                    threshold=node.threshold,
                    observation_value=obs_val,
                    direction=direction,
                    rule_text=f"{node.feature_name} ({obs_val:.2f}) {cmp_symbol} {node.threshold:.2f} → {'Left' if direction == 'left' else 'Right'}",
                    predicted_value=node.predicted_value,
                    samples=node.samples,
                )
            )

    leaf_node = nodes_by_id[visited_ids[-1]]
    return visited_ids, steps, leaf_node


def run_dynamic_live_inference(
    *,
    trained_bundle: dict[str, Any],
    base_features: list[str],
    raw_input: dict[str, Any],
) -> dict[str, Any]:
    """Run live inference for ANY dataset, ANY task mode (Regression, Classification, Clustering), and ANY algorithm."""
    clean_input: dict[str, Any] = {}
    for col in base_features:
        clean_input[col] = raw_input.get(col)

    row_df = pd.DataFrame([clean_input])
    active_derived = trained_bundle.get("active_derived_features", [])
    row_fe = apply_derived_features_to_frame(row_df, active_derived) if active_derived else row_df

    derived_computed: dict[str, Any] = {}
    for fname in active_derived:
        val = row_fe.iloc[0][fname]
        if pd.isna(val):
            derived_computed[fname] = None
        elif isinstance(val, (np.floating, float)):
            derived_computed[fname] = round(float(val), 3)
        else:
            derived_computed[fname] = str(val)

    pipeline: Pipeline = trained_bundle["pipeline"]
    preprocessor = pipeline.named_steps["preprocessor"]
    estimator = pipeline.named_steps["regressor"]
    task_type = trained_bundle.get("task_type", "regression")
    algorithm = trained_bundle.get("algorithm", "decision_tree")
    algorithm_label = trained_bundle.get("algorithm_label", "DecisionTreeRegressor")
    encoded_names: list[str] = trained_bundle["encoded_feature_names"]
    nodes_list: list[TreeNodeData] = trained_bundle["nodes"]

    X_enc = np.asarray(preprocessor.transform(row_fe), dtype=float)

    result: dict[str, Any] = {
        "task_type": task_type,
        "algorithm": algorithm,
        "algorithm_label": algorithm_label,
        "predicted_price": 0.0,
        "predicted_label": None,
        "class_probabilities": [],
        "assigned_cluster": None,
        "centroid_distances": [],
        "input_features": clean_input,
        "derived_features_computed": derived_computed,
        "final_leaf_node_id": None,
        "leaf_prediction": None,
        "leaf_samples": None,
        "leaf_impurity": None,
        "node_ids": [],
        "steps": [],
        "tree_nodes": [],
        "linear_intercept": None,
        "linear_contributions": [],
        "forest_tree_count": None,
        "forest_prediction_std": None,
        "forest_prediction_min": None,
        "forest_prediction_max": None,
    }

    if task_type == "regression":
        result["predicted_price"] = round(float(estimator.predict(X_enc)[0]), 2)
    elif task_type == "classification":
        result["predicted_label"] = str(estimator.predict(X_enc)[0])
        if hasattr(estimator, "predict_proba"):
            probs = estimator.predict_proba(X_enc)[0]
            labels = trained_bundle.get("class_labels") or [str(c) for c in estimator.classes_]
            result["class_probabilities"] = sorted(
                [
                    ClassProbabilityItem(label=str(labels[i]), probability=round(float(probs[i]), 4))
                    for i in range(len(labels))
                ],
                key=lambda item: item.probability,
                reverse=True,
            )
    else:  # clustering
        centroids: dict[int, np.ndarray] = trained_bundle.get("cluster_centroids", {})
        dists: list[CentroidDistanceItem] = []
        for cid, centroid_vec in sorted(centroids.items()):
            d = float(np.linalg.norm(X_enc[0] - centroid_vec))
            dists.append(CentroidDistanceItem(cluster=int(cid), distance=round(d, 3)))
        dists.sort(key=lambda item: item.distance)
        result["centroid_distances"] = dists
        if hasattr(estimator, "predict"):
            result["assigned_cluster"] = int(estimator.predict(X_enc)[0])
        elif dists:
            result["assigned_cluster"] = dists[0].cluster
        else:
            result["assigned_cluster"] = -1

    # Algorithm-specific explainability
    if algorithm in ("decision_tree", "decision_tree_classifier") and nodes_list:
        visited_ids, steps, leaf_node = _trace_single_tree(
            tree_estimator=estimator,
            X_enc=X_enc,
            encoded_names=encoded_names,
            nodes_list=nodes_list,
        )
        result.update(
            {
                "final_leaf_node_id": leaf_node.node_id,
                "leaf_prediction": leaf_node.predicted_value,
                "leaf_samples": leaf_node.samples,
                "leaf_impurity": leaf_node.impurity,
                "node_ids": visited_ids,
                "steps": steps,
                "tree_nodes": nodes_list,
            }
        )

    elif algorithm in ("random_forest", "random_forest_classifier") and nodes_list:
        visited_ids, steps, leaf_node = _trace_single_tree(
            tree_estimator=estimator.estimators_[0],
            X_enc=X_enc,
            encoded_names=encoded_names,
            nodes_list=nodes_list,
        )
        result.update(
            {
                "final_leaf_node_id": leaf_node.node_id,
                "leaf_prediction": leaf_node.predicted_value,
                "leaf_samples": leaf_node.samples,
                "leaf_impurity": leaf_node.impurity,
                "node_ids": visited_ids,
                "steps": steps,
                "tree_nodes": nodes_list,
                "forest_tree_count": len(estimator.estimators_),
            }
        )
        if task_type == "regression":
            tree_preds = [float(est.predict(X_enc)[0]) for est in estimator.estimators_]
            result.update(
                {
                    "forest_prediction_std": _safe_float(float(np.std(tree_preds)), 2),
                    "forest_prediction_min": _safe_float(float(np.min(tree_preds)), 2),
                    "forest_prediction_max": _safe_float(float(np.max(tree_preds)), 2),
                }
            )

    elif algorithm in ("linear_regression", "logistic_regression") and hasattr(estimator, "coef_"):
        raw_int = estimator.intercept_
        intercept = _safe_float(
            float(np.asarray(raw_int).ravel()[0]) if np.ndim(raw_int) > 0 else float(raw_int),
            3 if task_type == "classification" else 2,
        )
        coef_matrix = np.asarray(estimator.coef_, dtype=float)
        coef_arr = coef_matrix[0] if coef_matrix.ndim == 2 else coef_matrix.ravel()
        contributions: list[LinearContributionItem] = []
        for i, fname in enumerate(encoded_names):
            val = float(X_enc[0, i])
            coef = float(coef_arr[i])
            contrib = val * coef
            if abs(val) > 1e-12 or abs(contrib) >= 0.01:
                contributions.append(
                    LinearContributionItem(
                        feature=fname,
                        value=round(val, 4),
                        coefficient=_safe_float(coef, 3 if task_type == "classification" else 2),
                        contribution=_safe_float(contrib, 3 if task_type == "classification" else 2),
                    )
                )
        contributions.sort(key=lambda item: abs(item.contribution), reverse=True)
        result.update(
            {
                "linear_intercept": intercept,
                "linear_contributions": contributions,
            }
        )

    return result


def run_live_inference(
    *,
    trained_bundle: dict[str, Any],
    req: LiveInferenceRequest,
) -> dict[str, Any]:
    """Backward-compatible wrapper for House Price live inference."""
    base_input = {
        "area_sqm": float(req.area_sqm),
        "bedrooms": int(req.bedrooms),
        "bathrooms": float(req.bathrooms),
        "property_age": float(req.property_age),
        "location": req.location.strip(),
        "distance_to_city_centre": float(req.distance_to_city_centre),
    }
    return run_dynamic_live_inference(
        trained_bundle=trained_bundle,
        base_features=list(base_input.keys()),
        raw_input=base_input,
    )
