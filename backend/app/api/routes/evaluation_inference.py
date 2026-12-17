"""API routes for Phase 7 (Multi-Task Evaluation & Comparison) and Phase 8 (Dynamic Live Inference)."""

from fastapi import APIRouter, Query

from app.core.exceptions import StudioError
from app.schemas.common import PhaseId
from app.schemas.evaluation_inference import (
    CompareConfigRequest,
    DynamicInferenceRequest,
    EvaluationOverviewResponse,
    FeatureInputField,
    InferenceSchemaResponse,
    LiveInferenceRequest,
    LiveInferenceResponse,
)
from app.schemas.session import ExperimentSessionResponse
from app.services.dataset_adapters import build_feature_input_schema
from app.services.evaluation_inference import (
    build_evaluation_payload,
    run_dynamic_live_inference,
    run_live_inference,
)
from app.services.session_manager import session_manager

router = APIRouter(prefix="/sessions/{session_id}", tags=["evaluation-and-inference"])


def _build_evaluation_response(session_id: str) -> EvaluationOverviewResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.EVALUATION_TUNING)
    if session.trained_model is None or session.engineered_bundle is None:
        raise StudioError(
            "No trained model is available. Complete Phase 6 Model Training first.",
            code="model_not_trained",
            status_code=409,
        )

    payload = build_evaluation_payload(
        trained_bundle=session.trained_model,
        engineered_bundle=session.engineered_bundle,
    )
    session_manager._sync_active_run_flags(session)

    return EvaluationOverviewResponse(
        session=session_manager.serialize_session(session),
        trained=True,
        task_type=session.trained_model.get("task_type", session.task_type),
        algorithm=session.trained_model.get("algorithm", "decision_tree"),
        algorithm_label=session.trained_model.get("algorithm_label", "DecisionTreeRegressor"),
        active_parameters=session.trained_model["hyperparameters"],
        train_metrics=payload["train_metrics"],
        test_metrics=payload["test_metrics"],
        r2_gap=payload["r2_gap"],
        fit_diagnosis=payload["fit_diagnosis"],
        tree_depth=session.trained_model["tree_depth"],
        node_count=session.trained_model["node_count"],
        leaf_count=session.trained_model["leaf_count"],
        actual_vs_predicted=payload["actual_vs_predicted"],
        residual_histogram=payload["residual_histogram"],
        largest_errors=payload["largest_errors"],
        feature_importances=session.trained_model["feature_importances"],
        saved_runs=list(session.saved_runs),
        classification_train_metrics=payload["classification_train_metrics"],
        classification_test_metrics=payload["classification_test_metrics"],
        confusion_matrix=payload["confusion_matrix"],
        roc_curve=payload["roc_curve"],
        clustering_metrics=payload["clustering_metrics"],
        pca_points=payload["pca_points"],
        cluster_profiles=payload["cluster_profiles"],
    )


# ---------------------------------------------------------------------------
# Phase 7: Model Evaluation & Hyperparameter Comparison
# ---------------------------------------------------------------------------

@router.get("/evaluation", response_model=EvaluationOverviewResponse)
def get_evaluation_overview(session_id: str) -> EvaluationOverviewResponse:
    return _build_evaluation_response(session_id)


@router.post("/evaluation/save-current", response_model=EvaluationOverviewResponse)
def save_current_configuration(
    session_id: str,
    label: str | None = Query(default=None, max_length=60),
) -> EvaluationOverviewResponse:
    session = session_manager.get_session(session_id)
    session_manager.save_current_model_run(session, label=label)
    return _build_evaluation_response(session_id)


@router.post("/evaluation/compare", response_model=EvaluationOverviewResponse)
def compare_configuration(
    session_id: str,
    payload: CompareConfigRequest,
) -> EvaluationOverviewResponse:
    session = session_manager.get_session(session_id)
    session_manager.compare_hyperparameter_config(session, payload)
    return _build_evaluation_response(session_id)


@router.post("/evaluation/compare/{run_id}/activate", response_model=EvaluationOverviewResponse)
def activate_configuration(session_id: str, run_id: str) -> EvaluationOverviewResponse:
    session = session_manager.get_session(session_id)
    session_manager.activate_saved_run(session, run_id)
    return _build_evaluation_response(session_id)


@router.delete("/evaluation/compare/{run_id}", response_model=EvaluationOverviewResponse)
def delete_configuration(session_id: str, run_id: str) -> EvaluationOverviewResponse:
    session = session_manager.get_session(session_id)
    session_manager.delete_saved_run(session, run_id)
    return _build_evaluation_response(session_id)


@router.post("/phases/evaluation/complete", response_model=ExperimentSessionResponse)
def complete_evaluation(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.get_session(session_id)
    if session.trained_model is None:
        raise StudioError(
            "Train a model before completing Phase 7 Evaluation.",
            code="model_not_trained",
            status_code=409,
        )
    metric_name = session.trained_model.get("primary_metric_name", "Score")
    metric_val = session.trained_model.get("primary_metric_value")
    metric_str = f"{metric_name}={metric_val:.3f}" if metric_val is not None else metric_name
    session_manager.complete_phase(
        session,
        PhaseId.EVALUATION_TUNING,
        artifact={
            "saved_runs_count": len(session.saved_runs),
            "primary_metric_value": metric_val,
        },
        reason=(
            f"Completed Model Evaluation ({metric_str}; "
            f"{len(session.saved_runs)} comparison run(s) recorded)."
        ),
    )
    return session_manager.serialize_session(session)


# ---------------------------------------------------------------------------
# Phase 8: Live Inference (Legacy House Price + Dynamic Any-Dataset)
# ---------------------------------------------------------------------------

@router.get("/inference/schema", response_model=InferenceSchemaResponse)
def get_inference_schema(session_id: str) -> InferenceSchemaResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.LIVE_INFERENCE)
    if session.trained_model is None or session.engineered_bundle is None:
        raise StudioError(
            "No trained model is available for live inference.",
            code="model_not_trained",
            status_code=409,
        )
    base_features = list(session.engineered_bundle["base_features"])
    _, active_df = session.active_dataframe()
    raw_fields = build_feature_input_schema(active_df, base_features)
    return InferenceSchemaResponse(
        session_id=session.session_id,
        task_type=session.task_type,
        target_column=session.target_column,
        algorithm=session.trained_model.get("algorithm", "decision_tree"),
        algorithm_label=session.trained_model.get("algorithm_label", "Model"),
        fields=[FeatureInputField(**f) for f in raw_fields],
    )


@router.post("/inference/predict-dynamic", response_model=LiveInferenceResponse)
def predict_dynamic(
    session_id: str,
    payload: DynamicInferenceRequest,
) -> LiveInferenceResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.LIVE_INFERENCE)
    if session.trained_model is None or session.engineered_bundle is None:
        raise StudioError(
            "No trained model is available for live inference.",
            code="model_not_trained",
            status_code=409,
        )
    result = run_dynamic_live_inference(
        trained_bundle=session.trained_model,
        base_features=list(session.engineered_bundle["base_features"]),
        raw_input=payload.features,
    )

    if session.phase_statuses[PhaseId.LIVE_INFERENCE] != "completed":
        if result["task_type"] == "classification":
            summary = f"predicted class '{result['predicted_label']}'"
        elif result["task_type"] == "clustering":
            summary = f"assigned Cluster #{result['assigned_cluster']}"
        else:
            summary = f"predicted {result['predicted_price']:,.2f}"
        session_manager.complete_phase(
            session,
            PhaseId.LIVE_INFERENCE,
            artifact={"last_prediction": summary},
            reason=f"Ran live inference ({summary}).",
        )

    return LiveInferenceResponse(
        session=session_manager.serialize_session(session),
        **result,
    )


@router.post("/inference/predict", response_model=LiveInferenceResponse)
def predict_house_price(
    session_id: str,
    payload: LiveInferenceRequest,
) -> LiveInferenceResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.LIVE_INFERENCE)
    if session.trained_model is None:
        raise StudioError(
            "No trained model is available for live inference.",
            code="model_not_trained",
            status_code=409,
        )

    result = run_live_inference(
        trained_bundle=session.trained_model,
        req=payload,
    )

    if session.phase_statuses[PhaseId.LIVE_INFERENCE] != "completed":
        algo_label = result.get("algorithm_label", "model")
        suffix = (
            f", Leaf #{result['final_leaf_node_id']}"
            if result.get("final_leaf_node_id") is not None
            else f", {algo_label}"
        )
        session_manager.complete_phase(
            session,
            PhaseId.LIVE_INFERENCE,
            artifact={"last_predicted_price": result["predicted_price"]},
            reason=f"Ran live inference (predicted ${result['predicted_price']:,.0f}{suffix}).",
        )

    return LiveInferenceResponse(
        session=session_manager.serialize_session(session),
        **result,
    )
