"""API routes for Phase 6 (Multi-Algorithm Training & Model Inspection)."""

from typing import Literal
from fastapi import APIRouter, Query

from app.core.exceptions import StudioError
from app.schemas.common import PhaseId
from app.schemas.model_training import (
    DecisionPathResponse,
    ForestTreeResponse,
    ModelTrainingResponse,
    TrainModelRequest,
)
from app.services.model_training import (
    extract_forest_member_tree,
    trace_observation_decision_path,
)
from app.services.session_manager import session_manager

router = APIRouter(prefix="/sessions/{session_id}/model", tags=["model-training"])


def _serialize_model_response(session_id: str) -> ModelTrainingResponse:
    session = session_manager.get_session(session_id)
    trained = session.trained_model

    if trained is None:
        return ModelTrainingResponse(
            session=session_manager.serialize_session(session),
            trained=False,
        )

    return ModelTrainingResponse(
        session=session_manager.serialize_session(session),
        trained=True,
        algorithm=trained.get("algorithm", "decision_tree"),
        algorithm_label=trained.get("algorithm_label", "DecisionTreeRegressor"),
        hyperparameters=trained["hyperparameters"],
        training_duration_ms=trained["training_duration_ms"],
        training_samples=trained["training_samples"],
        test_samples=trained["test_samples"],
        tree_depth=trained["tree_depth"],
        node_count=trained["node_count"],
        leaf_count=trained["leaf_count"],
        n_estimators=trained.get("n_estimators"),
        intercept=trained.get("intercept"),
        train_r2=trained["train_r2"],
        test_r2=trained["test_r2"],
        test_rmse=trained["test_rmse"],
        test_mae=trained["test_mae"],
        encoded_feature_names=trained["encoded_feature_names"],
        feature_importances=trained["feature_importances"],
        coefficients=trained.get("coefficients", []),
        nodes=trained["nodes"],
        sample_observations=trained["sample_observations"],
    )


@router.get("", response_model=ModelTrainingResponse)
def get_model_state(session_id: str) -> ModelTrainingResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.MODEL_TRAINING)
    return _serialize_model_response(session_id)


@router.post("/train", response_model=ModelTrainingResponse)
def train_model(
    session_id: str,
    payload: TrainModelRequest,
) -> ModelTrainingResponse:
    session = session_manager.get_session(session_id)
    session_manager.train_model(session, payload)
    return _serialize_model_response(session_id)


@router.get("/decision-path", response_model=DecisionPathResponse)
def get_decision_path(
    session_id: str,
    dataset: Literal["test", "train"] = Query(default="test"),
    row_index: int = Query(default=0, ge=0),
) -> DecisionPathResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.MODEL_TRAINING)
    if session.trained_model is None or session.engineered_bundle is None:
        raise StudioError(
            "Train a model before tracing an observation decision path.",
            code="model_not_trained",
            status_code=409,
        )
    return trace_observation_decision_path(
        session_id=session.session_id,
        trained_bundle=session.trained_model,
        engineered_bundle=session.engineered_bundle,
        dataset=dataset,
        row_index=row_index,
    )


@router.get("/forest-tree", response_model=ForestTreeResponse)
def get_forest_member_tree(
    session_id: str,
    tree_index: int = Query(default=0, ge=0),
) -> ForestTreeResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.MODEL_TRAINING)
    if session.trained_model is None:
        raise StudioError(
            "Train a RandomForestRegressor before inspecting member trees.",
            code="model_not_trained",
            status_code=409,
        )
    return extract_forest_member_tree(
        session_id=session.session_id,
        trained_bundle=session.trained_model,
        tree_index=tree_index,
    )
