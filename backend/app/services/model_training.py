"""Real Scikit-learn multi-task, multi-algorithm training, tree extraction, and inspection service."""

from __future__ import annotations

import math
import time
from typing import Any, Literal

import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.metrics import (
    accuracy_score,
    davies_bouldin_score,
    mean_absolute_error,
    r2_score,
    root_mean_squared_error,
    silhouette_score,
)
from sklearn.pipeline import Pipeline

from app.core.config import settings
from app.core.exceptions import StudioError
from app.schemas.model_training import (
    ClusterPoint2D,
    ClusterProfileItem,
    CoefficientItem,
    DecisionPathResponse,
    DecisionPathStep,
    FeatureImportanceItem,
    ForestTreeResponse,
    ObservationOption,
    TrainModelRequest,
    TreeNodeData,
)
from app.services.algorithm_registry import build_estimator_from_registry
from app.services.splitting_features import build_and_fit_preprocessor


def _safe_float(val: float, digits: int = 4) -> float:
    if math.isnan(val) or math.isinf(val):
        return 0.0
    return round(float(val), digits)


def extract_tree_nodes(
    tree_estimator: Any,
    feature_names: list[str],
    class_labels: list[str] | None = None,
) -> list[TreeNodeData]:
    """Extract every node directly from a fitted sklearn tree_ structure (Regressor or Classifier)."""
    tree = tree_estimator.tree_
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

        node_vals = values[node_id].ravel()
        pred_label: str | None = None
        if class_labels and len(node_vals) == len(class_labels):
            top_idx = int(np.argmax(node_vals))
            pred_label = str(class_labels[top_idx])
            total_w = float(np.sum(node_vals))
            pred_val = round(float(node_vals[top_idx] / total_w) * 100.0, 1) if total_w > 0 else 0.0
        else:
            pred_val = round(float(node_vals[0]), 2)

        imp_val = _safe_float(float(impurities[node_id]), 3)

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
                predicted_label=pred_label,
                impurity=imp_val,
            )
        )

    return nodes


def train_decision_tree_pipeline(
    *,
    engineered_bundle: dict[str, Any],
    params: TrainModelRequest,
    task_type: str = "regression",
) -> dict[str, Any]:
    """Fit a complete sklearn Pipeline (algorithm-aware preprocessor + selected estimator)."""
    X_train_fe: pd.DataFrame = engineered_bundle["X_train_fe"]
    X_test_fe: pd.DataFrame = engineered_bundle["X_test_fe"]
    y_train: pd.Series = engineered_bundle["y_train"]
    y_test: pd.Series = engineered_bundle["y_test"]

    estimator, algorithm_label, spec = build_estimator_from_registry(
        params.algorithm,
        params.merged_params(),
    )

    if spec.task_type != task_type:
        raise StudioError(
            f"Algorithm '{params.algorithm}' is for {spec.task_type}, not {task_type}.",
            code="algorithm_task_mismatch",
            status_code=422,
        )

    # Build fresh leakage-safe preprocessor with algorithm-aware StandardScaler
    prep_bundle = build_and_fit_preprocessor(
        X_train_fe,
        X_test_fe,
        apply_scaling=spec.requires_scaling,
    )
    preprocessor = prep_bundle["preprocessor"]
    encoded_feature_names = prep_bundle["encoded_feature_names"]
    X_train_enc = prep_bundle["X_train_encoded"]
    X_test_enc = prep_bundle["X_test_encoded"]

    pipeline = Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("regressor", estimator),
        ]
    )

    if spec.id == "agglomerative" and len(X_train_enc) > settings.max_agglomerative_rows:
        raise StudioError(
            (
                f"Agglomerative Clustering uses O(n²) memory and is capped at "
                f"{settings.max_agglomerative_rows:,} training rows (current: {len(X_train_enc):,}). "
                f"Use K-Means or DBSCAN for larger datasets."
            ),
            code="agglomerative_row_limit",
            status_code=422,
        )

    t0 = time.perf_counter()
    try:
        if task_type == "clustering":
            labels_train = estimator.fit_predict(X_train_enc)
        else:
            estimator.fit(X_train_enc, y_train)
            labels_train = None
    except ValueError as exc:
        raise StudioError(
            f"{algorithm_label} failed to fit with these parameters: {exc}",
            code="model_fit_error",
            status_code=422,
        ) from exc
    duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    # Common inspection slots
    tree_depth = 0
    node_count = 0
    leaf_count = 0
    n_estimators: int | None = None
    intercept: float | None = None
    coefficients: list[CoefficientItem] = []
    importances: list[FeatureImportanceItem] = []
    nodes: list[TreeNodeData] = []
    class_labels: list[str] = []
    cluster_count: int | None = None
    sil_score: float | None = None
    db_score: float | None = None
    inertia_val: float | None = None
    pca_points: list[ClusterPoint2D] = []
    cluster_profiles: list[ClusterProfileItem] = []
    pca_var: list[float] = []
    pca_model: Any = None
    cluster_centroids: dict[int, np.ndarray] = {}

    y_train_pred: np.ndarray
    y_test_pred: np.ndarray
    y_test_proba: np.ndarray | None = None

    train_r2: float | None = None
    test_r2: float | None = None
    test_rmse: float | None = None
    test_mae: float | None = None
    primary_metric_name = "Test R²"
    primary_metric_value: float | None = None
    train_primary_metric: float | None = None

    # -----------------------------------------------------------------------
    # TASK-SPECIFIC METRICS & STRUCTURAL INSPECTION
    # -----------------------------------------------------------------------
    if task_type == "regression":
        y_train_pred = np.asarray(estimator.predict(X_train_enc), dtype=float)
        y_test_pred = np.asarray(estimator.predict(X_test_enc), dtype=float)
        train_r2 = _safe_float(float(r2_score(y_train, y_train_pred)), 4)
        test_r2 = _safe_float(float(r2_score(y_test, y_test_pred)), 4)
        test_rmse = _safe_float(float(root_mean_squared_error(y_test, y_test_pred)), 2)
        test_mae = _safe_float(float(mean_absolute_error(y_test, y_test_pred)), 2)
        primary_metric_name = "Test R²"
        primary_metric_value = test_r2
        train_primary_metric = train_r2

    elif task_type == "classification":
        class_labels = [str(c) for c in estimator.classes_]
        y_train_pred = np.asarray(estimator.predict(X_train_enc), dtype=object)
        y_test_pred = np.asarray(estimator.predict(X_test_enc), dtype=object)
        if hasattr(estimator, "predict_proba"):
            y_test_proba = np.asarray(estimator.predict_proba(X_test_enc), dtype=float)
        train_acc = _safe_float(float(accuracy_score(y_train, y_train_pred)), 4)
        test_acc = _safe_float(float(accuracy_score(y_test, y_test_pred)), 4)
        primary_metric_name = "Test Accuracy"
        primary_metric_value = test_acc
        train_primary_metric = train_acc
        # Populate train_r2 / test_r2 aliases with accuracy for legacy status consumers
        train_r2 = train_acc
        test_r2 = test_acc

    else:  # clustering
        assert labels_train is not None
        y_train_pred = np.asarray(labels_train, dtype=int)
        if hasattr(estimator, "predict"):
            y_test_pred = np.asarray(estimator.predict(X_test_enc), dtype=int)
        else:
            y_test_pred = np.zeros(len(X_test_enc), dtype=int)

        unique_clusters = sorted(int(c) for c in set(y_train_pred) if int(c) != -1)
        cluster_count = len(unique_clusters)
        if cluster_count >= 2:
            # Exclude DBSCAN noise (-1) if present when computing silhouette
            valid_mask = y_train_pred != -1
            n_valid = int(valid_mask.sum())
            if n_valid > cluster_count:
                sil_sample = (
                    settings.silhouette_sample_size
                    if n_valid > settings.silhouette_sample_size
                    else None
                )
                sil_score = _safe_float(
                    float(
                        silhouette_score(
                            X_train_enc[valid_mask],
                            y_train_pred[valid_mask],
                            sample_size=sil_sample,
                            random_state=42,
                        )
                    ),
                    4,
                )
                db_score = _safe_float(float(davies_bouldin_score(X_train_enc[valid_mask], y_train_pred[valid_mask])), 4)
        if hasattr(estimator, "inertia_"):
            inertia_val = _safe_float(float(estimator.inertia_), 2)

        primary_metric_name = "Silhouette"
        primary_metric_value = sil_score if sil_score is not None else 0.0
        train_primary_metric = primary_metric_value
        train_r2 = primary_metric_value
        test_r2 = primary_metric_value

        # Compute centroids in encoded space for live nearest-cluster inference
        for cid in unique_clusters:
            mask = y_train_pred == cid
            if mask.any():
                cluster_centroids[cid] = np.mean(X_train_enc[mask], axis=0)

        # 2D PCA projection of training observations
        if X_train_enc.shape[1] >= 2:
            pca_model = PCA(n_components=2, random_state=42)
            coords = pca_model.fit_transform(X_train_enc)
            pca_var = [_safe_float(float(v), 4) for v in pca_model.explained_variance_ratio_]
        else:
            coords = np.column_stack([X_train_enc[:, 0], np.zeros(len(X_train_enc))])
            pca_var = [1.0, 0.0]

        for idx in range(min(350, len(coords))):
            pca_points.append(
                ClusterPoint2D(
                    row_index=idx + 1,
                    x=round(float(coords[idx, 0]), 3),
                    y=round(float(coords[idx, 1]), 3),
                    cluster=int(y_train_pred[idx]),
                )
            )

        # Cluster profile means in original numeric units
        num_orig_cols = [c for c in X_train_fe.columns if pd.api.types.is_numeric_dtype(X_train_fe[c])][:6]
        total_n = len(y_train_pred)
        for cid in sorted(int(c) for c in set(y_train_pred)):
            mask = y_train_pred == cid
            cnt = int(mask.sum())
            means: dict[str, float] = {}
            for col in num_orig_cols:
                vals = pd.to_numeric(X_train_fe.loc[mask, col], errors="coerce").dropna()
                means[col] = _safe_float(float(vals.mean()), 2) if len(vals) > 0 else 0.0
            cluster_profiles.append(
                ClusterProfileItem(
                    cluster=cid,
                    count=cnt,
                    pct=round((cnt / total_n) * 100.0, 1) if total_n else 0.0,
                    feature_means=means,
                )
            )

    # -----------------------------------------------------------------------
    # ALGORITHM-SPECIFIC STRUCTURAL EXTRACTION
    # -----------------------------------------------------------------------
    if params.algorithm in ("decision_tree", "decision_tree_classifier"):
        tree_depth = int(estimator.get_depth())
        node_count = int(estimator.tree_.node_count)
        leaf_count = int(estimator.get_n_leaves())
        nodes = extract_tree_nodes(
            estimator,
            encoded_feature_names,
            class_labels=class_labels if task_type == "classification" else None,
        )

    elif params.algorithm in ("random_forest", "random_forest_classifier"):
        estimators = estimator.estimators_
        n_estimators = len(estimators)
        tree_depth = int(round(float(np.mean([t.get_depth() for t in estimators]))))
        node_count = int(sum(int(t.tree_.node_count) for t in estimators))
        leaf_count = int(sum(int(t.get_n_leaves()) for t in estimators))
        nodes = extract_tree_nodes(
            estimators[0],
            encoded_feature_names,
            class_labels=class_labels if task_type == "classification" else None,
        )

    if hasattr(estimator, "feature_importances_"):
        importances = [
            FeatureImportanceItem(
                feature=encoded_feature_names[i],
                importance=_safe_float(float(estimator.feature_importances_[i]), 4),
            )
            for i in range(len(encoded_feature_names))
        ]
        importances.sort(key=lambda item: item.importance, reverse=True)

    if hasattr(estimator, "coef_"):
        raw_intercept = estimator.intercept_
        intercept_scalar = (
            float(np.asarray(raw_intercept).ravel()[0])
            if np.ndim(raw_intercept) > 0
            else float(raw_intercept)
        )
        intercept = _safe_float(intercept_scalar, 3 if task_type == "classification" else 2)
        coef_matrix = np.asarray(estimator.coef_, dtype=float)
        coef_arr = coef_matrix[0] if coef_matrix.ndim == 2 else coef_matrix.ravel()
        coefficients = [
            CoefficientItem(
                feature=encoded_feature_names[i],
                coefficient=_safe_float(float(coef_arr[i]), 3 if task_type == "classification" else 2),
            )
            for i in range(len(encoded_feature_names))
        ]
        coefficients.sort(key=lambda item: abs(item.coefficient), reverse=True)

        if not importances:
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

    # Build selectable real observation options (first 20 test rows for supervised tasks)
    sample_obs: list[ObservationOption] = []
    if task_type != "clustering":
        preview_cols = list(X_test_fe.columns[:3])
        for idx in range(min(20, len(X_test_fe))):
            row = X_test_fe.iloc[idx]
            snippets = [f"{c}={row[c]}" for c in preview_cols if pd.notna(row[c])]
            if task_type == "regression":
                actual_p = round(float(y_test.iloc[idx]), 2)
                pred_p = round(float(y_test_pred[idx]), 2)
                sample_obs.append(
                    ObservationOption(
                        dataset="test",
                        row_index=idx,
                        actual_price=actual_p,
                        predicted_price=pred_p,
                        summary_label=f"Test #{idx + 1}: {', '.join(snippets[:2])} (Actual {actual_p:,.0f})",
                    )
                )
            else:
                actual_lbl = str(y_test.iloc[idx])
                pred_lbl = str(y_test_pred[idx])
                sample_obs.append(
                    ObservationOption(
                        dataset="test",
                        row_index=idx,
                        actual_label=actual_lbl,
                        predicted_label=pred_lbl,
                        summary_label=f"Test #{idx + 1}: {', '.join(snippets[:2])} (Actual: {actual_lbl})",
                    )
                )

    return {
        "pipeline": pipeline,
        "task_type": task_type,
        "algorithm": params.algorithm,
        "algorithm_label": algorithm_label,
        "requires_scaling": spec.requires_scaling,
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
        "primary_metric_name": primary_metric_name,
        "primary_metric_value": primary_metric_value,
        "train_primary_metric": train_primary_metric,
        "train_r2": train_r2,
        "test_r2": test_r2,
        "test_rmse": test_rmse,
        "test_mae": test_mae,
        "class_labels": class_labels,
        "cluster_count": cluster_count,
        "silhouette_score": sil_score,
        "davies_bouldin_score": db_score,
        "inertia": inertia_val,
        "pca_variance_explained": pca_var,
        "pca_points": pca_points,
        "cluster_profiles": cluster_profiles,
        "pca_model": pca_model,
        "cluster_centroids": cluster_centroids,
        "feature_importances": importances,
        "coefficients": coefficients,
        "nodes": nodes,
        "sample_observations": sample_obs,
        "y_train_pred": y_train_pred,
        "y_test_pred": y_test_pred,
        "y_test_proba": y_test_proba,
    }


def extract_forest_member_tree(
    *,
    session_id: str,
    trained_bundle: dict[str, Any],
    tree_index: int = 0,
) -> ForestTreeResponse:
    """Extract a specific member tree from a fitted RandomForest (Regressor or Classifier)."""
    if trained_bundle.get("algorithm") not in ("random_forest", "random_forest_classifier"):
        raise StudioError(
            "Forest tree inspection is only available when a Random Forest model is trained.",
            code="not_random_forest",
            status_code=422,
        )

    pipeline: Pipeline = trained_bundle["pipeline"]
    rf = pipeline.named_steps["regressor"]
    total_trees = len(rf.estimators_)
    if tree_index < 0 or tree_index >= total_trees:
        raise StudioError(
            f"tree_index {tree_index} is out of range (0..{total_trees - 1}).",
            code="invalid_tree_index",
            status_code=422,
        )

    member = rf.estimators_[tree_index]
    nodes = extract_tree_nodes(
        member,
        trained_bundle["encoded_feature_names"],
        class_labels=trained_bundle.get("class_labels") or None,
    )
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
    task_type = trained_bundle.get("task_type", "regression")
    if algorithm not in ("decision_tree", "random_forest", "decision_tree_classifier", "random_forest_classifier"):
        raise StudioError(
            "Decision path tracing applies to Decision Tree and Random Forest models.",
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

    actual_price = 0.0
    pred_price = 0.0
    residual = 0.0
    actual_label: str | None = None
    pred_label: str | None = None

    if task_type == "regression":
        pred_price = round(float(regressor.predict(X_enc)[0]), 2)
        actual_price = round(float(y_series.iloc[row_index]), 2)
        residual = round(actual_price - pred_price, 2)
    else:
        pred_label = str(regressor.predict(X_enc)[0])
        actual_label = str(y_series.iloc[row_index])

    tree_estimator = (
        regressor.estimators_[0]
        if algorithm in ("random_forest", "random_forest_classifier")
        else regressor
    )
    indicator = tree_estimator.decision_path(X_enc)
    visited_ids = [int(i) for i in indicator.indices]

    steps: list[DecisionPathStep] = []
    for pos, nid in enumerate(visited_ids):
        node = nodes_by_id[nid]
        if node.is_leaf:
            leaf_desc = (
                f"Leaf class: {node.predicted_label} ({node.predicted_value:.1f}%, n={node.samples})"
                if node.predicted_label is not None
                else f"Leaf prediction: ${node.predicted_value:,.0f} (n={node.samples})"
            )
            steps.append(
                DecisionPathStep(
                    node_id=nid,
                    depth=node.depth,
                    is_leaf=True,
                    direction="leaf",
                    rule_text=leaf_desc,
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
        residual=residual,
        actual_label=actual_label,
        predicted_label=pred_label,
        input_features=raw_inputs,
        node_ids=visited_ids,
        steps=steps,
    )
