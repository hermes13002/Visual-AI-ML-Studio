"""API routes for Phase 4 (Splitting & Preprocessing) and Phase 5 (Feature Engineering)."""

from fastapi import APIRouter, Query

from app.schemas.common import PhaseId
from app.schemas.session import ExperimentSessionResponse
from app.schemas.splitting_features import (
    DerivedFeatureName,
    FeatureActionRequest,
    FeatureEngineeringStateResponse,
    FeaturePreviewResponse,
    SplitConfigRequest,
    SplitPreprocessingResponse,
)
from app.services.session_manager import session_manager
from app.services.splitting_features import (
    LEAKAGE_GUARD_NOTE,
    SCALING_EXPLANATION,
    build_feature_catalog,
    build_preview_rows,
    execute_train_test_split_and_preprocess,
    preview_derived_feature,
)

router = APIRouter(prefix="/sessions/{session_id}", tags=["splitting-and-features"])


def _serialize_split_response(
    session_id: str,
    bundle: dict,
    configured: bool,
) -> SplitPreprocessingResponse:
    session = session_manager.get_session(session_id)
    train_rows = int(len(bundle["X_train"]))
    test_rows = int(len(bundle["X_test"]))
    usable = bundle["total_usable_rows"]

    preview = build_preview_rows(
        bundle["X_train"],
        bundle["X_train_encoded"],
        bundle["encoded_feature_names"],
        limit=8,
    )

    return SplitPreprocessingResponse(
        session=session_manager.serialize_session(session),
        configured=configured,
        config=bundle["config"],
        total_rows_before_split=bundle["total_rows_before_split"],
        dropped_missing_target_rows=bundle["dropped_missing_target_rows"],
        total_usable_rows=usable,
        train_rows=train_rows,
        test_rows=test_rows,
        train_pct_actual=round((train_rows / usable) * 100.0, 1) if usable else 0.0,
        test_pct_actual=round((test_rows / usable) * 100.0, 1) if usable else 0.0,
        numeric_features=bundle["numeric_features"],
        categorical_features=bundle["categorical_features"],
        encoded_feature_names=bundle["encoded_feature_names"],
        scaling_explanation=SCALING_EXPLANATION,
        leakage_guard_note=LEAKAGE_GUARD_NOTE,
        train_target_summary=bundle["train_target_summary"],
        test_target_summary=bundle["test_target_summary"],
        target_distribution=bundle["target_distribution"],
        location_distribution=bundle["location_distribution"],
        transformations=bundle["transformations"],
        preview_rows=preview,
    )


def _serialize_feature_state(session_id: str, bundle: dict) -> FeatureEngineeringStateResponse:
    session = session_manager.get_session(session_id)
    active = bundle["active_derived_features"]
    preview = build_preview_rows(
        bundle["X_train_fe"],
        bundle["X_train_encoded"],
        bundle["encoded_feature_names"],
        limit=8,
    )
    return FeatureEngineeringStateResponse(
        session=session_manager.serialize_session(session),
        base_features=bundle["base_features"],
        active_derived_features=active,
        catalog=build_feature_catalog(active, available_columns=bundle["base_features"]),
        encoded_feature_names=bundle["encoded_feature_names"],
        encoded_feature_count=len(bundle["encoded_feature_names"]),
        train_shape=list(bundle["X_train_encoded"].shape),
        test_shape=list(bundle["X_test_encoded"].shape),
        preview_rows=preview,
    )


# ---------------------------------------------------------------------------
# Phase 4: Splitting & Preprocessing
# ---------------------------------------------------------------------------

@router.get("/splitting", response_model=SplitPreprocessingResponse)
def get_splitting_state(session_id: str) -> SplitPreprocessingResponse:
    session = session_manager.get_session(session_id)
    session_manager.ensure_phase_accessible(session, PhaseId.SPLITTING_PREPROCESSING)
    if session.split_bundle is not None:
        return _serialize_split_response(session_id, session.split_bundle, configured=True)

    # Preview default 80/20 split without marking Phase 4 completed yet
    _, active_df = session.active_dataframe()
    preview_bundle = execute_train_test_split_and_preprocess(
        active_df,
        SplitConfigRequest(),
        task_type=session.task_type,
        target_column=session.target_column,
        ignored_columns=session.ignored_columns,
    )
    return _serialize_split_response(session_id, preview_bundle, configured=False)


@router.post("/splitting/configure", response_model=SplitPreprocessingResponse)
def configure_splitting(
    session_id: str,
    payload: SplitConfigRequest,
) -> SplitPreprocessingResponse:
    session = session_manager.get_session(session_id)
    bundle = session_manager.configure_split_and_preprocess(session, payload)
    return _serialize_split_response(session_id, bundle, configured=True)


# ---------------------------------------------------------------------------
# Phase 5: Feature Engineering
# ---------------------------------------------------------------------------

@router.get("/features", response_model=FeatureEngineeringStateResponse)
def get_feature_engineering_state(session_id: str) -> FeatureEngineeringStateResponse:
    session = session_manager.get_session(session_id)
    bundle = session_manager.ensure_engineered_bundle(session)
    return _serialize_feature_state(session_id, bundle)


@router.get("/features/preview", response_model=FeaturePreviewResponse)
def get_feature_preview(
    session_id: str,
    feature: DerivedFeatureName = Query(...),
) -> FeaturePreviewResponse:
    session = session_manager.get_session(session_id)
    bundle = session_manager.ensure_engineered_bundle(session)
    assert session.split_bundle is not None
    return preview_derived_feature(
        session_id=session.session_id,
        X_train=session.split_bundle["X_train"],
        y_train=session.split_bundle["y_train"],
        feature_name=feature,
        active_features=bundle["active_derived_features"],
    )


@router.post("/features/add", response_model=FeatureEngineeringStateResponse)
def add_derived_feature(
    session_id: str,
    payload: FeatureActionRequest,
) -> FeatureEngineeringStateResponse:
    session = session_manager.get_session(session_id)
    bundle = session_manager.update_derived_features(
        session, feature_name=payload.feature_name, action="add"
    )
    return _serialize_feature_state(session_id, bundle)


@router.post("/features/remove", response_model=FeatureEngineeringStateResponse)
def remove_derived_feature(
    session_id: str,
    payload: FeatureActionRequest,
) -> FeatureEngineeringStateResponse:
    session = session_manager.get_session(session_id)
    bundle = session_manager.update_derived_features(
        session, feature_name=payload.feature_name, action="remove"
    )
    return _serialize_feature_state(session_id, bundle)


@router.post("/phases/feature-engineering/complete", response_model=ExperimentSessionResponse)
def complete_feature_engineering(session_id: str) -> ExperimentSessionResponse:
    session = session_manager.get_session(session_id)
    bundle = session_manager.ensure_engineered_bundle(session)
    session_manager.complete_phase(
        session,
        PhaseId.FEATURE_ENGINEERING,
        artifact={
            "active_derived_features": bundle["active_derived_features"],
            "encoded_feature_count": len(bundle["encoded_feature_names"]),
        },
        reason=(
            f"Completed Feature Engineering ({len(bundle['active_derived_features'])} derived "
            f"feature(s); {len(bundle['encoded_feature_names'])} encoded model inputs)."
        ),
    )
    return session_manager.serialize_session(session)

