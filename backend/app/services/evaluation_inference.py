"""Model evaluation metrics, multi-algorithm comparison, and live inference service."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

import numpy as np
import pandas as pd
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
    root_mean_squared_error,
)
from sklearn.pipeline import Pipeline

from app.schemas.evaluation_inference import (
    ActualPredictedPoint,
    LinearContributionItem,
    LiveInferenceRequest,
    RegressionMetricSet,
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


def build_evaluation_payload(
    *,
    trained_bundle: dict[str, Any],
    engineered_bundle: dict[str, Any],
) -> dict[str, Any]:
    """Compute full train/test metrics, actual-vs-predicted points, residuals, and error tables."""
    y_train = np.asarray(engineered_bundle["y_train"], dtype=float)
    y_test = np.asarray(engineered_bundle["y_test"], dtype=float)
    y_train_pred = np.asarray(trained_bundle["y_train_pred"], dtype=float)
    y_test_pred = np.asarray(trained_bundle["y_test_pred"], dtype=float)

    train_metrics = compute_regression_metrics(y_train, y_train_pred)
    test_metrics = compute_regression_metrics(y_test, y_test_pred)
    algorithm = trained_bundle.get("algorithm", "decision_tree")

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
            advice = "Try adding non-linear derived features or switching to Decision Tree / Random Forest."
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
            bin_label=f"${edges[i] / 1000:+.0f}k–${edges[i + 1] / 1000:+.0f}k",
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
    }


def make_comparison_run(
    *,
    trained_bundle: dict[str, Any],
    engineered_bundle: dict[str, Any],
    label: str | None = None,
    is_active: bool = False,
) -> SavedComparisonRun:
    """Create a SavedComparisonRun record from any real fitted estimator bundle."""
    y_train = np.asarray(engineered_bundle["y_train"], dtype=float)
    y_test = np.asarray(engineered_bundle["y_test"], dtype=float)
    train_metrics = compute_regression_metrics(y_train, trained_bundle["y_train_pred"])
    test_metrics = compute_regression_metrics(y_test, trained_bundle["y_test_pred"])

    params = trained_bundle["hyperparameters"]
    algorithm = trained_bundle.get("algorithm", params.algorithm)
    algorithm_label = trained_bundle.get("algorithm_label", "DecisionTreeRegressor")

    if algorithm == "linear_regression":
        auto_label = f"Ridge(α={params.alpha:g})" if params.alpha > 0 else "LinearRegression"
    elif algorithm == "random_forest":
        depth_str = str(params.max_depth) if params.max_depth is not None else "None"
        auto_label = f"RF({params.n_estimators}, d={depth_str}, l={params.min_samples_leaf})"
    else:
        depth_str = str(params.max_depth) if params.max_depth is not None else "None"
        auto_label = f"DT(d={depth_str}, s={params.min_samples_split}, l={params.min_samples_leaf})"

    return SavedComparisonRun(
        run_id=uuid4().hex[:8],
        label=(label or auto_label).strip(),
        algorithm=algorithm,
        algorithm_label=algorithm_label,
        created_at=datetime.now(timezone.utc),
        parameters=params,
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
            steps.append(
                DecisionPathStep(
                    node_id=nid,
                    depth=node.depth,
                    is_leaf=True,
                    direction="leaf",
                    rule_text=f"Reached Leaf #{nid}: predicted ${node.predicted_value:,.0f} (n={node.samples})",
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


def run_live_inference(
    *,
    trained_bundle: dict[str, Any],
    req: LiveInferenceRequest,
) -> dict[str, Any]:
    """Predict house price for custom inputs using the active fitted pipeline & explain the result."""
    base_input = {
        "area_sqm": float(req.area_sqm),
        "bedrooms": int(req.bedrooms),
        "bathrooms": float(req.bathrooms),
        "property_age": float(req.property_age),
        "location": req.location.strip(),
        "distance_to_city_centre": float(req.distance_to_city_centre),
    }

    row_df = pd.DataFrame([base_input])
    active_derived = trained_bundle["active_derived_features"]
    row_fe = apply_derived_features_to_frame(row_df, active_derived)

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
    regressor = pipeline.named_steps["regressor"]
    algorithm = trained_bundle.get("algorithm", "decision_tree")
    algorithm_label = trained_bundle.get("algorithm_label", "DecisionTreeRegressor")
    encoded_names: list[str] = trained_bundle["encoded_feature_names"]
    nodes_list: list[TreeNodeData] = trained_bundle["nodes"]

    X_enc = np.asarray(preprocessor.transform(row_fe), dtype=float)
    predicted_price = round(float(regressor.predict(X_enc)[0]), 2)

    result: dict[str, Any] = {
        "algorithm": algorithm,
        "algorithm_label": algorithm_label,
        "predicted_price": predicted_price,
        "input_features": base_input,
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

    if algorithm == "decision_tree":
        visited_ids, steps, leaf_node = _trace_single_tree(
            tree_estimator=regressor,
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

    elif algorithm == "linear_regression":
        intercept = _safe_float(float(regressor.intercept_), 2)
        coef_arr = np.asarray(regressor.coef_, dtype=float).ravel()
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
                        coefficient=_safe_float(coef, 2),
                        contribution=_safe_float(contrib, 2),
                    )
                )
        contributions.sort(key=lambda item: abs(item.contribution), reverse=True)
        result.update(
            {
                "linear_intercept": intercept,
                "linear_contributions": contributions,
            }
        )

    elif algorithm == "random_forest":
        tree_preds = [float(est.predict(X_enc)[0]) for est in regressor.estimators_]
        visited_ids, steps, leaf_node = _trace_single_tree(
            tree_estimator=regressor.estimators_[0],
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
                "forest_tree_count": len(tree_preds),
                "forest_prediction_std": _safe_float(float(np.std(tree_preds)), 2),
                "forest_prediction_min": _safe_float(float(np.min(tree_preds)), 2),
                "forest_prediction_max": _safe_float(float(np.max(tree_preds)), 2),
            }
        )

    return result
