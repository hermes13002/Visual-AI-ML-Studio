"""Real Scikit-learn multi-algorithm training, tree extraction, and model inspection service."""

from __future__ import annotations

import math
import time
from typing import Any, Literal

import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.tree import DecisionTreeRegressor

from app.core.exceptions import StudioError
from app.schemas.model_training import (
    CoefficientItem,
    DecisionPathResponse,
    DecisionPathStep,
    FeatureImportanceItem,
    ForestTreeResponse,
    ObservationOption,
    TrainModelRequest,
    TreeNodeData,
)


def _safe_float(val: float, digits: int = 4) -> float:
    if math.isnan(val) or math.isinf(val):
        return 0.0
    return round(float(val), digits)


def _build_estimator(params: TrainModelRequest) -> tuple[Any, str]:
    """Instantiate the requested Scikit-learn regressor and return (estimator, display_label)."""
    if params.algorithm == "linear_regression":
        if params.alpha > 0:
            return (
                Ridge(
                    alpha=params.alpha,
                    fit_intercept=params.fit_intercept,
                    random_state=params.random_state,
                ),
                f"Ridge (α={params.alpha:g})",
            )
        return (
            LinearRegression(fit_intercept=params.fit_intercept),
            "LinearRegression",
        )

    if params.algorithm == "random_forest":
        return (
            RandomForestRegressor(
                n_estimators=params.n_estimators,
                max_depth=params.max_depth,
                min_samples_split=params.min_samples_split,
                min_samples_leaf=params.min_samples_leaf,
                criterion=params.criterion,
                random_state=params.random_state,
                n_jobs=-1,
            ),
            f"RandomForest ({params.n_estimators} trees)",
        )

    return (
        DecisionTreeRegressor(
            max_depth=params.max_depth,
            min_samples_split=params.min_samples_split,
            min_samples_leaf=params.min_samples_leaf,
            criterion=params.criterion,
            random_state=params.random_state,
        ),
        "DecisionTreeRegressor",
    )


def extract_tree_nodes(
    regressor: DecisionTreeRegressor,
    feature_names: list[str],
) -> list[TreeNodeData]:
    """Extract every node directly from a fitted sklearn tree_ structure."""
    tree = regressor.tree_
    children_left = tree.children_left
    children_right = tree.children_right
    feature_indices = tree.feature
    thresholds = tree.threshold
    n_node_samples = tree.n_node_samples
    impurities = tree.impurity
    values = tree.value

    depths: dict[int, int] = {}
    stack: list[tuple[int, int]] = [(0, 0)]
    while stack:
        nid, depth = stack.pop()
        depths[nid] = depth
        left_id = int(children_left[nid])
        right_id = int(children_right[nid])
        if left_id != -1:
            stack.append((left_id, depth + 1))
        if right_id != -1:
            stack.append((right_id, depth + 1))

    nodes: list[TreeNodeData] = []
    for node_id in range(int(tree.node_count)):
        left_id = int(children_left[node_id])
        right_id = int(children_right[node_id])
        is_leaf = left_id == -1 and right_id == -1

        if is_leaf:
            feat_name = None
            threshold = None
            split_rule = None
        else:
            feat_idx = int(feature_indices[node_id])
            feat_name = feature_names[feat_idx] if 0 <= feat_idx < len(feature_names) else f"feature_{feat_idx}"
            threshold = round(float(thresholds[node_id]), 4)
            split_rule = f"{feat_name} <= {threshold:.2f}"

        pred_val = round(float(values[node_id].ravel()[0]), 2)
        imp_val = _safe_float(float(impurities[node_id]), 2)

        nodes.append(
            TreeNodeData(
                node_id=node_id,
                depth=depths.get(node_id, 0),
                is_leaf=is_leaf,
                feature_name=feat_name,
                threshold=threshold,
                split_rule=split_rule,
                left_child_id=None if is_leaf else left_id,
                right_child_id=None if is_leaf else right_id,
                samples=int(n_node_samples[node_id]),
                predicted_value=pred_val,
                impurity=imp_val,
            )
        )

    return nodes


def train_decision_tree_pipeline(
    *,
    engineered_bundle: dict[str, Any],
    params: TrainModelRequest,
) -> dict[str, Any]:
    """Fit a complete sklearn Pipeline (preprocessor + selected regressor) on X_train_fe."""
    X_train_fe: pd.DataFrame = engineered_bundle["X_train_fe"]
    X_test_fe: pd.DataFrame = engineered_bundle["X_test_fe"]
    y_train: pd.Series = engineered_bundle["y_train"]
    y_test: pd.Series = engineered_bundle["y_test"]

    preprocessor = clone(engineered_bundle["preprocessor"])
    regressor, algorithm_label = _build_estimator(params)

    pipeline = Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("regressor", regressor),
        ]
    )

    t0 = time.perf_counter()
    try:
        pipeline.fit(X_train_fe, y_train)
    except ValueError as exc:
        raise StudioError(
            f"{algorithm_label} failed to fit with these parameters: {exc}",
            code="model_fit_error",
            status_code=422,
        ) from exc
    duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    fitted_preprocessor = pipeline.named_steps["preprocessor"]
    fitted_regressor = pipeline.named_steps["regressor"]
    encoded_feature_names = [str(n) for n in fitted_preprocessor.get_feature_names_out()]

    y_train_pred = pipeline.predict(X_train_fe)
    y_test_pred = pipeline.predict(X_test_fe)

    train_r2 = _safe_float(float(r2_score(y_train, y_train_pred)), 4)
    test_r2 = _safe_float(float(r2_score(y_test, y_test_pred)), 4)
    test_rmse = _safe_float(float(root_mean_squared_error(y_test, y_test_pred)), 2)
    test_mae = _safe_float(float(mean_absolute_error(y_test, y_test_pred)), 2)

    # Algorithm-specific structural inspection
    tree_depth = 0
    node_count = 0
    leaf_count = 0
    n_estimators: int | None = None
    intercept: float | None = None
    coefficients: list[CoefficientItem] = []
    importances: list[FeatureImportanceItem] = []
    nodes: list[TreeNodeData] = []

    if params.algorithm == "decision_tree":
        tree_depth = int(fitted_regressor.get_depth())
        node_count = int(fitted_regressor.tree_.node_count)
        leaf_count = int(fitted_regressor.get_n_leaves())
        importances = [
            FeatureImportanceItem(
                feature=encoded_feature_names[i],
                importance=_safe_float(float(fitted_regressor.feature_importances_[i]), 4),
            )
            for i in range(len(encoded_feature_names))
        ]
        importances.sort(key=lambda item: item.importance, reverse=True)
        nodes = extract_tree_nodes(fitted_regressor, encoded_feature_names)

    elif params.algorithm == "random_forest":
        estimators = fitted_regressor.estimators_
        n_estimators = len(estimators)
        tree_depth = int(round(float(np.mean([t.get_depth() for t in estimators]))))
        node_count = int(sum(int(t.tree_.node_count) for t in estimators))
        leaf_count = int(sum(int(t.get_n_leaves()) for t in estimators))
        importances = [
            FeatureImportanceItem(
                feature=encoded_feature_names[i],
                importance=_safe_float(float(fitted_regressor.feature_importances_[i]), 4),
            )
            for i in range(len(encoded_feature_names))
        ]
        importances.sort(key=lambda item: item.importance, reverse=True)
        nodes = extract_tree_nodes(estimators[0], encoded_feature_names)

    elif params.algorithm == "linear_regression":
        intercept = _safe_float(float(fitted_regressor.intercept_), 2)
        coef_arr = np.asarray(fitted_regressor.coef_, dtype=float).ravel()
        coefficients = [
            CoefficientItem(
                feature=encoded_feature_names[i],
                coefficient=_safe_float(float(coef_arr[i]), 2),
            )
            for i in range(len(encoded_feature_names))
        ]
        coefficients.sort(key=lambda item: abs(item.coefficient), reverse=True)

        # Standardized effect magnitude (|coef_i * std(X_train_enc_i)|) normalized to sum to 1
        X_train_enc = np.asarray(fitted_preprocessor.transform(X_train_fe), dtype=float)
        stds = np.std(X_train_enc, axis=0)
        raw_imp = np.abs(coef_arr * stds)
        total_imp = float(np.sum(raw_imp))
        importances = [
            FeatureImportanceItem(
                feature=encoded_feature_names[i],
                importance=_safe_float(float(raw_imp[i] / total_imp) if total_imp > 0 else 0.0, 4),
            )
            for i in range(len(encoded_feature_names))
        ]
        importances.sort(key=lambda item: item.importance, reverse=True)

    # Build selectable real observation options (first 20 test rows)
    sample_obs: list[ObservationOption] = []
    for idx in range(min(20, len(X_test_fe))):
        row = X_test_fe.iloc[idx]
        loc_str = str(row["location"]) if "location" in row and pd.notna(row["location"]) else "N/A"
        area_str = f"{float(row['area_sqm']):.0f}m²" if "area_sqm" in row and pd.notna(row["area_sqm"]) else "?m²"
        bed_str = f"{int(round(float(row['bedrooms'])))}BR" if "bedrooms" in row and pd.notna(row["bedrooms"]) else "?BR"
        actual_p = round(float(y_test.iloc[idx]), 2)
        pred_p = round(float(y_test_pred[idx]), 2)
        sample_obs.append(
            ObservationOption(
                dataset="test",
                row_index=idx,
                actual_price=actual_p,
                predicted_price=pred_p,
                summary_label=f"Test #{idx + 1}: {loc_str}, {area_str}, {bed_str} (Actual ${actual_p:,.0f})",
            )
        )

    return {
        "pipeline": pipeline,
        "algorithm": params.algorithm,
        "algorithm_label": algorithm_label,
        "hyperparameters": params,
        "active_derived_features": list(engineered_bundle["active_derived_features"]),
        "encoded_feature_names": encoded_feature_names,
        "training_duration_ms": duration_ms,
        "training_samples": int(len(X_train_fe)),
        "test_samples": int(len(X_test_fe)),
        "tree_depth": tree_depth,
        "node_count": node_count,
        "leaf_count": leaf_count,
        "n_estimators": n_estimators,
        "intercept": intercept,
        "train_r2": train_r2,
        "test_r2": test_r2,
        "test_rmse": test_rmse,
        "test_mae": test_mae,
        "feature_importances": importances,
        "coefficients": coefficients,
        "nodes": nodes,
        "sample_observations": sample_obs,
        "y_train_pred": np.asarray(y_train_pred, dtype=float),
        "y_test_pred": np.asarray(y_test_pred, dtype=float),
    }


def extract_forest_member_tree(
    *,
    session_id: str,
    trained_bundle: dict[str, Any],
    tree_index: int = 0,
) -> ForestTreeResponse:
    """Extract a specific member tree from a fitted RandomForestRegressor."""
    if trained_bundle.get("algorithm") != "random_forest":
        raise StudioError(
            "Forest tree inspection is only available when RandomForestRegressor is trained.",
            code="not_random_forest",
            status_code=422,
        )

    pipeline: Pipeline = trained_bundle["pipeline"]
    rf: RandomForestRegressor = pipeline.named_steps["regressor"]
    total_trees = len(rf.estimators_)
    if tree_index < 0 or tree_index >= total_trees:
        raise StudioError(
            f"tree_index {tree_index} is out of range (0..{total_trees - 1}).",
            code="invalid_tree_index",
            status_code=422,
        )

    member = rf.estimators_[tree_index]
    nodes = extract_tree_nodes(member, trained_bundle["encoded_feature_names"])
    return ForestTreeResponse(
        session_id=session_id,
        tree_index=tree_index,
        total_trees=total_trees,
        tree_depth=int(member.get_depth()),
        node_count=int(member.tree_.node_count),
        leaf_count=int(member.get_n_leaves()),
        nodes=nodes,
    )


def trace_observation_decision_path(
    *,
    session_id: str,
    trained_bundle: dict[str, Any],
    engineered_bundle: dict[str, Any],
    dataset: Literal["test", "train"] = "test",
    row_index: int = 0,
) -> DecisionPathResponse:
    """Trace a real observation through the fitted tree (or Tree #1 of a Random Forest)."""
    algorithm = trained_bundle.get("algorithm", "decision_tree")
    if algorithm == "linear_regression":
        raise StudioError(
            "Decision path tracing applies to tree-based models. Inspect the linear coefficients instead.",
            code="unsupported_for_algorithm",
            status_code=422,
        )

    X_df: pd.DataFrame = engineered_bundle["X_test_fe"] if dataset == "test" else engineered_bundle["X_train_fe"]
    y_series: pd.Series = engineered_bundle["y_test"] if dataset == "test" else engineered_bundle["y_train"]

    if row_index < 0 or row_index >= len(X_df):
        raise StudioError(
            f"row_index {row_index} is out of range for {dataset} split (0..{len(X_df) - 1}).",
            code="invalid_row_index",
            status_code=422,
        )

    pipeline: Pipeline = trained_bundle["pipeline"]
    preprocessor = pipeline.named_steps["preprocessor"]
    regressor = pipeline.named_steps["regressor"]
    encoded_names: list[str] = trained_bundle["encoded_feature_names"]
    nodes_by_id: dict[int, TreeNodeData] = {n.node_id: n for n in trained_bundle["nodes"]}

    row_df = X_df.iloc[[row_index]]
    X_enc = np.asarray(preprocessor.transform(row_df), dtype=float)
    pred_price = round(float(regressor.predict(X_enc)[0]), 2)
    actual_price = round(float(y_series.iloc[row_index]), 2)

    tree_estimator = regressor.estimators_[0] if algorithm == "random_forest" else regressor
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
                    rule_text=f"Leaf prediction: ${node.predicted_value:,.0f} (n={node.samples})",
                    predicted_value=node.predicted_value,
                    samples=node.samples,
                )
            )
        else:
            assert node.feature_name is not None and node.threshold is not None
            feat_idx = encoded_names.index(node.feature_name)
            obs_val = round(float(X_enc[0, feat_idx]), 4)
            next_id = visited_ids[pos + 1] if pos + 1 < len(visited_ids) else None
            direction: Literal["left", "right"] = "left" if next_id == node.left_child_id else "right"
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

    raw_inputs = {
        col: (
            None
            if pd.isna(row_df.iloc[0][col])
            else (
                round(float(row_df.iloc[0][col]), 2)
                if isinstance(row_df.iloc[0][col], (np.floating, float))
                else (
                    int(row_df.iloc[0][col])
                    if isinstance(row_df.iloc[0][col], (np.integer, int))
                    else str(row_df.iloc[0][col])
                )
            )
        )
        for col in row_df.columns
    }

    return DecisionPathResponse(
        session_id=session_id,
        dataset=dataset,
        row_index=row_index,
        actual_price=actual_price,
        predicted_price=pred_price,
        residual=round(actual_price - pred_price, 2),
        input_features=raw_inputs,
        node_ids=visited_ids,
        steps=steps,
    )
