"""In-memory multi-task experiment session manager with CSV upload and strict phase invalidation."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

import pandas as pd

from app.core.config import settings
from app.core.exceptions import PhaseLockedError, SessionNotFoundError, StudioError
from app.schemas.cleaning_eda import CleaningHistoryEntry, CleaningOperationRequest
from app.schemas.common import (
    DatasetDescriptor,
    ExperimentMetadata,
    PHASE_ORDER,
    PhaseId,
    PhaseState,
    PhaseStatus,
    TaskType,
)
from app.schemas.evaluation_inference import CompareConfigRequest, SavedComparisonRun
from app.schemas.model_training import TrainModelRequest
from app.schemas.session import (
    ColumnOverview,
    CreateCsvSessionRequest,
    DatasetStatusSummary,
    ExperimentSessionResponse,
    ModelStatusSummary,
    RawDatasetPreviewResponse,
    SessionEvent,
    UpdateSessionConfigRequest,
)
from app.schemas.splitting_features import DerivedFeatureName, SplitConfigRequest
from app.services.data_cleaning import apply_cleaning_operation
from app.services.data_profiling import compute_row_quality_masks
from app.services.dataset_adapters import (
    generate_customer_churn_dataset,
    generate_customer_segmentation_dataset,
    parse_uploaded_csv,
)
from app.services.dataset_generator import generate_house_price_dataset
from app.services.evaluation_inference import make_comparison_run
from app.services.experiment_catalog import (
    CUSTOMER_CHURN_EXPERIMENT_ID,
    CUSTOMER_SEGMENTATION_EXPERIMENT_ID,
    CUSTOM_CSV_EXPERIMENT_ID,
    get_experiment,
)
from app.services.model_training import train_decision_tree_pipeline
from app.services.splitting_features import (
    apply_derived_features_to_frame,
    build_and_fit_preprocessor,
    execute_train_test_split_and_preprocess,
)

PHASE_DEFINITIONS: dict[PhaseId, tuple[str, str, bool]] = {
    PhaseId.DATA_UNDERSTANDING: (
        "Data Understanding",
        "Inspect schema, raw records, missingness, duplicates, and task configuration.",
        True,
    ),
    PhaseId.DATA_CLEANING: (
        "Data Cleaning",
        "Standardise categorical labels, deduplicate rows, and handle missing values or outliers.",
        True,
    ),
    PhaseId.EDA: (
        "Exploratory Data Analysis",
        "Examine distributions, feature correlations, and interactive statistical relationships.",
        True,
    ),
    PhaseId.SPLITTING_PREPROCESSING: (
        "Splitting & Preprocessing",
        "Split train/test before fitting training-only imputers, encoders, and scalers.",
        True,
    ),
    PhaseId.FEATURE_ENGINEERING: (
        "Feature Engineering",
        "Engineer derived features and inspect the final model input matrix.",
        True,
    ),
    PhaseId.MODEL_TRAINING: (
        "Model Training",
        "Select an algorithm, tune hyperparameters, and inspect internal model structure.",
        True,
    ),
    PhaseId.EVALUATION_TUNING: (
        "Evaluation & Tuning",
        "Inspect task metrics, diagnostics, and benchmark multiple algorithms side by side.",
        True,
    ),
    PhaseId.LIVE_INFERENCE: (
        "Live Inference",
        "Score custom inputs in real time and explain the active model's prediction.",
        True,
    ),
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _generate_dataset_for_experiment(experiment: ExperimentMetadata) -> pd.DataFrame:
    if experiment.id == CUSTOMER_CHURN_EXPERIMENT_ID:
        return generate_customer_churn_dataset(
            seed=experiment.dataset.random_seed,
            n_records=experiment.dataset.record_count,
        )
    if experiment.id == CUSTOMER_SEGMENTATION_EXPERIMENT_ID:
        return generate_customer_segmentation_dataset(
            seed=experiment.dataset.random_seed,
            n_records=experiment.dataset.record_count,
        )
    return generate_house_price_dataset(
        total_rows=experiment.dataset.record_count,
        seed=experiment.dataset.random_seed,
    )


@dataclass
class ExperimentSession:
    session_id: str
    experiment_code: str
    experiment: ExperimentMetadata
    created_at: datetime
    updated_at: datetime
    raw_df: pd.DataFrame
    task_type: TaskType = "regression"
    target_column: str | None = "price"
    ignored_columns: list[str] = field(default_factory=list)
    is_custom_csv: bool = False
    original_raw_df: pd.DataFrame | None = None
    phase_statuses: dict[PhaseId, PhaseStatus] = field(default_factory=dict)
    phase_artifacts: dict[PhaseId, Any] = field(default_factory=dict)
    events: list[SessionEvent] = field(default_factory=list)
    # Downstream mutable artifacts (cleared automatically when upstream phases change)
    cleaned_df: pd.DataFrame | None = None
    cleaning_history: list[CleaningHistoryEntry] = field(default_factory=list)
    cleaning_snapshots: list[pd.DataFrame | None] = field(default_factory=list)
    split_bundle: dict[str, Any] | None = None
    engineered_bundle: dict[str, Any] | None = None
    trained_model: Any | None = None
    saved_runs: list[SavedComparisonRun] = field(default_factory=list)
    saved_run_bundles: dict[str, dict[str, Any]] = field(default_factory=dict)
    model_summary: ModelStatusSummary = field(default_factory=ModelStatusSummary)

    def current_phase(self) -> PhaseId:
        last_unlocked = PhaseId.DATA_UNDERSTANDING
        for phase_id in PHASE_ORDER:
            if self.phase_statuses[phase_id] in (PhaseStatus.AVAILABLE, PhaseStatus.COMPLETED):
                last_unlocked = phase_id
        return last_unlocked

    def active_dataframe(self) -> tuple[str, pd.DataFrame]:
        if self.cleaned_df is not None and len(self.cleaning_history) > 0:
            return ("cleaned", self.cleaned_df)
        if self.cleaned_df is not None:
            return ("raw", self.cleaned_df)
        return ("raw", self.raw_df)


class ExperimentSessionManager:
    """In-memory store for single-process interactive experiment sessions."""

    def __init__(
        self,
        max_sessions: int | None = None,
        session_ttl_minutes: int | None = None,
        max_cleaning_snapshots: int | None = None,
    ) -> None:
        self._sessions: dict[str, ExperimentSession] = {}
        self._session_counter: int = 0
        self._max_sessions: int = max_sessions if max_sessions is not None else settings.max_sessions
        self._session_ttl_minutes: int = (
            session_ttl_minutes if session_ttl_minutes is not None else settings.session_ttl_minutes
        )
        self._max_cleaning_snapshots: int = (
            max_cleaning_snapshots
            if max_cleaning_snapshots is not None
            else settings.max_cleaning_snapshots
        )

    def _evict_stale_and_overflow(self, reserve_slot: bool = False) -> None:
        """Evict expired idle sessions and enforce an LRU session cap to bound RAM."""
        now = _utc_now()
        if self._session_ttl_minutes > 0:
            cutoff = now - timedelta(minutes=self._session_ttl_minutes)
            expired_ids = [
                sid for sid, sess in self._sessions.items() if sess.updated_at < cutoff
            ]
            for sid in expired_ids:
                self._sessions.pop(sid, None)

        limit = max(1, self._max_sessions) - (1 if reserve_slot else 0)
        if len(self._sessions) > limit:
            ordered = sorted(self._sessions.items(), key=lambda kv: kv[1].updated_at)
            excess = len(self._sessions) - limit
            for sid, _ in ordered[:excess]:
                self._sessions.pop(sid, None)

    def _initial_statuses(self) -> dict[PhaseId, PhaseStatus]:
        return {
            phase_id: (
                PhaseStatus.AVAILABLE
                if phase_id == PhaseId.DATA_UNDERSTANDING
                else PhaseStatus.LOCKED
            )
            for phase_id in PHASE_ORDER
        }

    def create_session(self, experiment_id: str) -> ExperimentSession:
        experiment = get_experiment(experiment_id)
        now = _utc_now()
        self._session_counter += 1
        experiment_code = f"EXP-{self._session_counter:03d}"
        raw_df = _generate_dataset_for_experiment(experiment)

        session = ExperimentSession(
            session_id=uuid4().hex[:12],
            experiment_code=experiment_code,
            experiment=experiment,
            created_at=now,
            updated_at=now,
            raw_df=raw_df,
            task_type=experiment.ml_task,
            target_column=experiment.dataset.target_column,
            ignored_columns=[],
            is_custom_csv=False,
            original_raw_df=raw_df.copy(),
            phase_statuses=self._initial_statuses(),
            model_summary=ModelStatusSummary(task_type=experiment.ml_task),
            events=[
                SessionEvent(
                    timestamp=now,
                    phase_id=PhaseId.DATA_UNDERSTANDING,
                    event_type="session_created",
                    message=(
                        f"Initialized {experiment.title} ({len(raw_df)} rows, "
                        f"mode={experiment.ml_task}, seed={experiment.dataset.random_seed})."
                    ),
                )
            ],
        )
        self._evict_stale_and_overflow(reserve_slot=True)
        self._sessions[session.session_id] = session
        return session

    def create_csv_session(self, req: CreateCsvSessionRequest) -> ExperimentSession:
        raw_df, suggested_task, suggested_target = parse_uploaded_csv(
            csv_content=req.csv_content,
            filename=req.filename,
        )
        task_type: TaskType = req.task_type or suggested_task
        if task_type == "clustering":
            target_col = None
        else:
            target_col = req.target_column if req.target_column in raw_df.columns else suggested_target

        now = _utc_now()
        self._session_counter += 1
        experiment_code = f"CSV-{self._session_counter:03d}"
        clean_title = (req.title or req.filename.rsplit(".", 1)[0]).strip()[:80]
        feat_cols = [c for c in raw_df.columns if c != target_col]

        task_display = {
            "regression": "Tabular Regression",
            "classification": "Classification",
            "clustering": "Unsupervised Clustering",
        }[task_type]

        experiment = ExperimentMetadata(
            id=CUSTOM_CSV_EXPERIMENT_ID,
            title=clean_title or "Custom CSV Experiment",
            subtitle=f"Uploaded Dataset · {task_display} Laboratory",
            description=(
                f"Custom dataset uploaded from '{req.filename}' ({len(raw_df)} rows × "
                f"{len(raw_df.columns)} columns). Switch task mode or target column anytime in Phase 1."
            ),
            ml_category="Unsupervised Learning" if task_type == "clustering" else "Supervised Learning",
            task_type=task_display,
            ml_task=task_type,
            algorithm="Multi-Algorithm Registry",
            algorithm_class="sklearn",
            difficulty="Custom",
            estimated_minutes=15,
            dataset=DatasetDescriptor(
                name=req.filename,
                is_synthetic=False,
                disclaimer=f"User-uploaded CSV dataset ('{req.filename}') processed strictly in-memory for this session.",
                record_count=int(len(raw_df)),
                feature_columns=feat_cols,
                target_column=target_col,
                random_seed=settings.default_random_seed,
            ),
            workflow_highlights=[
                "Automatic schema inference for numeric and categorical columns",
                "Switch between Regression, Classification, and Clustering modes in Phase 1",
                "Algorithm-aware preprocessing with automatic StandardScaler when needed",
                "Dynamic Live Inference form auto-generated from your dataset schema",
            ],
        )

        session = ExperimentSession(
            session_id=uuid4().hex[:12],
            experiment_code=experiment_code,
            experiment=experiment,
            created_at=now,
            updated_at=now,
            raw_df=raw_df,
            task_type=task_type,
            target_column=target_col,
            ignored_columns=[],
            is_custom_csv=True,
            original_raw_df=raw_df.copy(),
            phase_statuses=self._initial_statuses(),
            model_summary=ModelStatusSummary(task_type=task_type),
            events=[
                SessionEvent(
                    timestamp=now,
                    phase_id=PhaseId.DATA_UNDERSTANDING,
                    event_type="csv_uploaded",
                    message=(
                        f"Loaded '{req.filename}' ({len(raw_df)} rows × {len(raw_df.columns)} cols, "
                        f"mode={task_type}, target={target_col or 'None'})."
                    ),
                )
            ],
        )
        self._evict_stale_and_overflow(reserve_slot=True)
        self._sessions[session.session_id] = session
        return session

    def update_session_config(
        self,
        session: ExperimentSession,
        req: UpdateSessionConfigRequest,
    ) -> ExperimentSession:
        """Update task_type, target_column, or ignored_columns and invalidate downstream phases (4..8)."""
        _, active_df = session.active_dataframe()
        cols = set(active_df.columns)

        if req.task_type != "clustering":
            if not req.target_column or req.target_column not in cols:
                raise StudioError(
                    "Select a valid target column for supervised Regression or Classification.",
                    code="invalid_target_column",
                    status_code=422,
                )
            target_col: str | None = req.target_column
        else:
            target_col = None

        ignored = [c for c in req.ignored_columns if c in cols and c != target_col]
        remaining_features = [c for c in active_df.columns if c != target_col and c not in ignored]
        if not remaining_features:
            raise StudioError(
                "At least one input feature column must remain active.",
                code="no_features_remaining",
                status_code=422,
            )

        session.task_type = req.task_type
        session.target_column = target_col
        session.ignored_columns = ignored
        session.experiment.ml_task = req.task_type
        session.experiment.dataset.target_column = target_col
        session.experiment.dataset.feature_columns = remaining_features

        # Invalidate Phases 4..8 (splitting, features, training, evaluation, inference)
        invalidated = self._invalidate_downstream(
            session, PHASE_ORDER.index(PhaseId.EDA)
        )
        # Keep Phase 4 available if EDA was already completed
        if session.phase_statuses[PhaseId.EDA] == PhaseStatus.COMPLETED:
            session.phase_statuses[PhaseId.SPLITTING_PREPROCESSING] = PhaseStatus.AVAILABLE
        else:
            session.phase_statuses[PhaseId.SPLITTING_PREPROCESSING] = PhaseStatus.LOCKED

        session.model_summary = ModelStatusSummary(task_type=req.task_type)
        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.DATA_UNDERSTANDING,
                event_type="config_updated",
                message=(
                    f"Updated task mode to {req.task_type} "
                    f"(target={target_col or 'None'}, ignored={len(ignored)})."
                ),
                invalidated_phases=invalidated,
            )
        )
        return session

    def get_session(self, session_id: str) -> ExperimentSession:
        self._evict_stale_and_overflow(reserve_slot=False)
        session = self._sessions.get(session_id)
        if session is None:
            raise SessionNotFoundError(session_id)
        session.updated_at = _utc_now()
        return session

    def reset_session(self, session_id: str) -> ExperimentSession:
        existing = self.get_session(session_id)
        now = _utc_now()
        if existing.is_custom_csv and existing.original_raw_df is not None:
            existing.raw_df = existing.original_raw_df.copy()
        else:
            existing.raw_df = _generate_dataset_for_experiment(existing.experiment)
        existing.phase_statuses = self._initial_statuses()
        existing.phase_artifacts.clear()
        existing.cleaned_df = None
        existing.cleaning_history.clear()
        existing.cleaning_snapshots.clear()
        existing.split_bundle = None
        existing.engineered_bundle = None
        existing.trained_model = None
        existing.saved_runs.clear()
        existing.saved_run_bundles.clear()
        existing.model_summary = ModelStatusSummary(task_type=existing.task_type)
        existing.updated_at = now
        existing.events = [
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.DATA_UNDERSTANDING,
                event_type="session_reset",
                message="Experiment reset to initial dataset state.",
                invalidated_phases=list(PHASE_ORDER[1:]),
            )
        ]
        return existing

    def ensure_phase_accessible(self, session: ExperimentSession, phase_id: PhaseId) -> None:
        if session.phase_statuses[phase_id] == PhaseStatus.LOCKED:
            phase_idx = PHASE_ORDER.index(phase_id)
            required = PHASE_ORDER[phase_idx - 1]
            raise PhaseLockedError(phase_id.value, required.value)

    def complete_phase(
        self,
        session: ExperimentSession,
        phase_id: PhaseId,
        *,
        artifact: Any = None,
        reason: str | None = None,
    ) -> list[PhaseId]:
        self.ensure_phase_accessible(session, phase_id)
        phase_idx = PHASE_ORDER.index(phase_id)
        was_already_completed = session.phase_statuses[phase_id] == PhaseStatus.COMPLETED

        session.phase_statuses[phase_id] = PhaseStatus.COMPLETED
        if artifact is not None:
            session.phase_artifacts[phase_id] = artifact

        invalidated: list[PhaseId] = []
        if was_already_completed:
            invalidated = self._invalidate_downstream(session, phase_idx)
        elif phase_idx + 1 < len(PHASE_ORDER):
            next_phase = PHASE_ORDER[phase_idx + 1]
            if session.phase_statuses[next_phase] == PhaseStatus.LOCKED:
                session.phase_statuses[next_phase] = PhaseStatus.AVAILABLE

        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=phase_id,
                event_type="phase_updated" if was_already_completed else "phase_completed",
                message=reason or f"Completed phase '{PHASE_DEFINITIONS[phase_id][0]}'.",
                invalidated_phases=invalidated,
            )
        )
        return invalidated

    def _invalidate_downstream(self, session: ExperimentSession, changed_idx: int) -> list[PhaseId]:
        invalidated: list[PhaseId] = []
        for idx in range(changed_idx + 1, len(PHASE_ORDER)):
            downstream_id = PHASE_ORDER[idx]
            had_state = (
                session.phase_statuses[downstream_id] != PhaseStatus.LOCKED
                or downstream_id in session.phase_artifacts
            )
            session.phase_artifacts.pop(downstream_id, None)
            session.phase_statuses[downstream_id] = (
                PhaseStatus.AVAILABLE if idx == changed_idx + 1 else PhaseStatus.LOCKED
            )
            if had_state:
                invalidated.append(downstream_id)

            if downstream_id == PhaseId.DATA_CLEANING:
                session.cleaned_df = None
                session.cleaning_history.clear()
                session.cleaning_snapshots.clear()
            elif downstream_id == PhaseId.SPLITTING_PREPROCESSING:
                session.split_bundle = None
            elif downstream_id == PhaseId.FEATURE_ENGINEERING:
                session.engineered_bundle = None
                session.saved_runs.clear()
                session.saved_run_bundles.clear()
            elif downstream_id == PhaseId.MODEL_TRAINING:
                session.trained_model = None
                session.model_summary = ModelStatusSummary(task_type=session.task_type)

        return invalidated

    def apply_cleaning_step(
        self,
        session: ExperimentSession,
        req: CleaningOperationRequest,
    ) -> CleaningHistoryEntry:
        self.ensure_phase_accessible(session, PhaseId.DATA_CLEANING)

        previous_snapshot = session.cleaned_df.copy() if session.cleaned_df is not None else None
        base_df = session.cleaned_df if session.cleaned_df is not None else session.raw_df

        updated_df, entry = apply_cleaning_operation(base_df, req)
        session.cleaning_snapshots.append(previous_snapshot)
        if len(session.cleaning_snapshots) > self._max_cleaning_snapshots:
            session.cleaning_snapshots.pop(0)
        session.cleaned_df = updated_df
        session.cleaning_history.append(entry)

        invalidated: list[PhaseId] = []
        if session.phase_statuses[PhaseId.DATA_CLEANING] == PhaseStatus.COMPLETED:
            invalidated = self._invalidate_downstream(
                session, PHASE_ORDER.index(PhaseId.DATA_CLEANING)
            )

        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.DATA_CLEANING,
                event_type="cleaning_applied",
                message=entry.summary,
                invalidated_phases=invalidated,
            )
        )
        return entry

    def undo_cleaning_step(self, session: ExperimentSession) -> CleaningHistoryEntry:
        self.ensure_phase_accessible(session, PhaseId.DATA_CLEANING)

        if not session.cleaning_history or not session.cleaning_snapshots:
            raise StudioError(
                "No cleaning operations available to undo.",
                code="nothing_to_undo",
                status_code=400,
            )

        reverted_entry = session.cleaning_history.pop()
        previous_snapshot = session.cleaning_snapshots.pop()
        session.cleaned_df = previous_snapshot

        invalidated: list[PhaseId] = []
        if session.phase_statuses[PhaseId.DATA_CLEANING] == PhaseStatus.COMPLETED:
            invalidated = self._invalidate_downstream(
                session, PHASE_ORDER.index(PhaseId.DATA_CLEANING)
            )

        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.DATA_CLEANING,
                event_type="cleaning_undone",
                message=f"Undid cleaning operation: {reverted_entry.summary}",
                invalidated_phases=invalidated,
            )
        )
        return reverted_entry

    def configure_split_and_preprocess(
        self,
        session: ExperimentSession,
        config: SplitConfigRequest,
    ) -> dict[str, Any]:
        self.ensure_phase_accessible(session, PhaseId.SPLITTING_PREPROCESSING)
        _, active_df = session.active_dataframe()

        bundle = execute_train_test_split_and_preprocess(
            active_df,
            config,
            task_type=session.task_type,
            target_column=session.target_column,
            ignored_columns=session.ignored_columns,
        )
        session.split_bundle = bundle
        session.engineered_bundle = None

        self.complete_phase(
            session,
            PhaseId.SPLITTING_PREPROCESSING,
            artifact={
                "train_rows": len(bundle["X_train"]),
                "test_rows": len(bundle["X_test"]),
                "random_seed": config.random_seed,
                "shuffle": config.shuffle,
            },
            reason=(
                f"Split dataset {config.train_pct}/{config.test_pct} "
                f"({len(bundle['X_train'])} train / {len(bundle['X_test'])} test, "
                f"mode={session.task_type}, seed={config.random_seed}) and fitted training-only preprocessor."
            ),
        )
        return bundle

    def ensure_engineered_bundle(self, session: ExperimentSession) -> dict[str, Any]:
        self.ensure_phase_accessible(session, PhaseId.FEATURE_ENGINEERING)
        if session.split_bundle is None:
            raise StudioError(
                "Train/test split must be configured before feature engineering.",
                code="split_not_configured",
                status_code=409,
            )
        if session.engineered_bundle is None:
            session.engineered_bundle = self._rebuild_engineered_bundle(session, [])
        return session.engineered_bundle

    def _rebuild_engineered_bundle(
        self,
        session: ExperimentSession,
        active_derived: list[DerivedFeatureName],
    ) -> dict[str, Any]:
        split_bundle = session.split_bundle
        assert split_bundle is not None

        X_train_fe = apply_derived_features_to_frame(split_bundle["X_train"], active_derived)
        X_test_fe = apply_derived_features_to_frame(split_bundle["X_test"], active_derived)
        fitted = build_and_fit_preprocessor(
            X_train_fe,
            X_test_fe,
            apply_scaling=(session.task_type == "clustering"),
        )

        return {
            "base_features": list(split_bundle["base_features"]),
            "active_derived_features": list(active_derived),
            "X_train_fe": X_train_fe,
            "X_test_fe": X_test_fe,
            "y_train": split_bundle["y_train"],
            "y_test": split_bundle["y_test"],
            **fitted,
        }

    def update_derived_features(
        self,
        session: ExperimentSession,
        *,
        feature_name: DerivedFeatureName,
        action: str,
    ) -> dict[str, Any]:
        current = self.ensure_engineered_bundle(session)
        active: list[DerivedFeatureName] = list(current["active_derived_features"])

        if action == "add":
            if feature_name not in active:
                active.append(feature_name)
            msg = f"Added derived feature '{feature_name}' and refitted training-only preprocessor."
        elif action == "remove":
            if feature_name in active:
                active.remove(feature_name)
            msg = f"Removed derived feature '{feature_name}' and refitted training-only preprocessor."
        else:
            raise StudioError(f"Unsupported feature action '{action}'.", status_code=422)

        updated = self._rebuild_engineered_bundle(session, active)
        session.engineered_bundle = updated

        invalidated: list[PhaseId] = []
        if session.phase_statuses[PhaseId.FEATURE_ENGINEERING] == PhaseStatus.COMPLETED:
            invalidated = self._invalidate_downstream(
                session, PHASE_ORDER.index(PhaseId.FEATURE_ENGINEERING)
            )

        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.FEATURE_ENGINEERING,
                event_type=f"feature_{action}ed",
                message=msg,
                invalidated_phases=invalidated,
            )
        )
        return updated

    def _build_model_summary(self, session: ExperimentSession, bundle: dict[str, Any]) -> ModelStatusSummary:
        return ModelStatusSummary(
            trained=True,
            algorithm=bundle.get("algorithm_label", "Model"),
            task_type=session.task_type,
            primary_metric_name=bundle.get("primary_metric_name", "Test R²"),
            primary_metric_value=bundle.get("primary_metric_value"),
            train_r2=bundle.get("train_r2"),
            test_r2=bundle.get("test_r2"),
            test_rmse=bundle.get("test_rmse"),
            tree_depth=bundle.get("tree_depth"),
            leaf_count=bundle.get("leaf_count"),
        )

    def train_model(
        self,
        session: ExperimentSession,
        params: TrainModelRequest,
    ) -> dict[str, Any]:
        self.ensure_phase_accessible(session, PhaseId.MODEL_TRAINING)
        engineered_bundle = self.ensure_engineered_bundle(session)

        trained_bundle = train_decision_tree_pipeline(
            engineered_bundle=engineered_bundle,
            params=params,
            task_type=session.task_type,
        )
        session.trained_model = trained_bundle
        session.model_summary = self._build_model_summary(session, trained_bundle)

        algo_label = trained_bundle["algorithm_label"]
        metric_name = trained_bundle["primary_metric_name"]
        metric_val = trained_bundle["primary_metric_value"]
        metric_str = f"{metric_name}={metric_val:.3f}" if metric_val is not None else metric_name

        self.complete_phase(
            session,
            PhaseId.MODEL_TRAINING,
            artifact={
                "task_type": session.task_type,
                "algorithm": params.algorithm,
                "algorithm_label": algo_label,
                "hyperparameters": params.model_dump(),
                "primary_metric_value": metric_val,
            },
            reason=(
                f"Trained {algo_label} ({metric_str}) "
                f"in {trained_bundle['training_duration_ms']:.1f} ms."
            ),
        )
        return trained_bundle

    def _sync_active_run_flags(self, session: ExperimentSession) -> None:
        active_params = (
            session.trained_model["hyperparameters"].model_dump()
            if session.trained_model is not None
            else None
        )
        for run in session.saved_runs:
            run.is_active = active_params is not None and run.parameters.model_dump() == active_params

    def save_current_model_run(
        self,
        session: ExperimentSession,
        label: str | None = None,
    ) -> SavedComparisonRun:
        self.ensure_phase_accessible(session, PhaseId.EVALUATION_TUNING)
        if session.trained_model is None or session.engineered_bundle is None:
            raise StudioError(
                "Train a model before saving a configuration for comparison.",
                code="model_not_trained",
                status_code=409,
            )
        if len(session.saved_runs) >= 8:
            raise StudioError(
                "Comparison table supports up to 8 saved configurations. Remove one first.",
                code="comparison_limit_reached",
                status_code=422,
            )

        run = make_comparison_run(
            trained_bundle=session.trained_model,
            engineered_bundle=session.engineered_bundle,
            label=label,
            is_active=True,
        )
        session.saved_runs.append(run)
        session.saved_run_bundles[run.run_id] = session.trained_model
        self._sync_active_run_flags(session)
        return run

    def compare_hyperparameter_config(
        self,
        session: ExperimentSession,
        req: CompareConfigRequest,
    ) -> SavedComparisonRun:
        self.ensure_phase_accessible(session, PhaseId.EVALUATION_TUNING)
        if session.engineered_bundle is None:
            raise StudioError(
                "Feature engineering bundle missing. Complete Phase 5 first.",
                code="features_not_ready",
                status_code=409,
            )
        if len(session.saved_runs) >= 8:
            raise StudioError(
                "Comparison table supports up to 8 saved configurations. Remove one first.",
                code="comparison_limit_reached",
                status_code=422,
            )

        bundle = train_decision_tree_pipeline(
            engineered_bundle=session.engineered_bundle,
            params=req.parameters,
            task_type=session.task_type,
        )
        run = make_comparison_run(
            trained_bundle=bundle,
            engineered_bundle=session.engineered_bundle,
            label=req.label,
            is_active=req.activate,
        )
        session.saved_runs.append(run)
        session.saved_run_bundles[run.run_id] = bundle

        if req.activate:
            self._promote_bundle(session, bundle, run.label)
        else:
            self._sync_active_run_flags(session)

        return run

    def activate_saved_run(self, session: ExperimentSession, run_id: str) -> SavedComparisonRun:
        self.ensure_phase_accessible(session, PhaseId.EVALUATION_TUNING)
        bundle = session.saved_run_bundles.get(run_id)
        run = next((r for r in session.saved_runs if r.run_id == run_id), None)
        if bundle is None or run is None:
            raise StudioError(
                f"Saved comparison run '{run_id}' was not found.",
                code="run_not_found",
                status_code=404,
            )
        self._promote_bundle(session, bundle, run.label)
        return run

    def delete_saved_run(self, session: ExperimentSession, run_id: str) -> None:
        self.ensure_phase_accessible(session, PhaseId.EVALUATION_TUNING)
        before = len(session.saved_runs)
        session.saved_runs = [r for r in session.saved_runs if r.run_id != run_id]
        session.saved_run_bundles.pop(run_id, None)
        if len(session.saved_runs) == before:
            raise StudioError(
                f"Saved comparison run '{run_id}' was not found.",
                code="run_not_found",
                status_code=404,
            )

    def _promote_bundle(
        self,
        session: ExperimentSession,
        bundle: dict[str, Any],
        label: str,
    ) -> None:
        session.trained_model = bundle
        session.model_summary = self._build_model_summary(session, bundle)
        self._sync_active_run_flags(session)
        now = _utc_now()
        session.updated_at = now
        metric_name = bundle.get("primary_metric_name", "Score")
        metric_val = bundle.get("primary_metric_value")
        metric_str = f"{metric_name}={metric_val:.3f}" if metric_val is not None else metric_name
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.EVALUATION_TUNING,
                event_type="model_activated",
                message=f"Activated model configuration '{label}' ({metric_str}).",
            )
        )

    def serialize_session(self, session: ExperimentSession) -> ExperimentSessionResponse:
        stage, active_df = session.active_dataframe()
        phases = [
            PhaseState(
                id=phase_id,
                index=idx + 1,
                title=PHASE_DEFINITIONS[phase_id][0],
                short_description=PHASE_DEFINITIONS[phase_id][1],
                status=session.phase_statuses[phase_id],
                implemented=PHASE_DEFINITIONS[phase_id][2],
            )
            for idx, phase_id in enumerate(PHASE_ORDER)
        ]

        masks = compute_row_quality_masks(active_df)
        dataset_status = DatasetStatusSummary(
            stage=stage,
            row_count=int(len(active_df)),
            column_count=int(len(active_df.columns)),
            missing_cell_count=int(active_df.isna().sum().sum()),
            duplicate_row_count=int(active_df.duplicated().sum()),
            anomaly_row_count=int(masks["is_anomaly"].sum()),
            inconsistent_label_count=int(masks["has_inconsistent_label"].sum()),
            is_synthetic=session.experiment.dataset.is_synthetic,
            random_seed=session.experiment.dataset.random_seed,
        )

        return ExperimentSessionResponse(
            session_id=session.session_id,
            experiment_code=session.experiment_code,
            experiment=session.experiment,
            task_type=session.task_type,
            target_column=session.target_column,
            ignored_columns=list(session.ignored_columns),
            available_columns=[str(c) for c in active_df.columns],
            is_custom_csv=session.is_custom_csv,
            created_at=session.created_at,
            updated_at=session.updated_at,
            current_phase=session.current_phase(),
            phases=phases,
            dataset_status=dataset_status,
            model_status=session.model_summary,
            recent_events=list(reversed(session.events[-12:])),
        )

    def build_raw_dataset_preview(
        self,
        session: ExperimentSession,
        limit: int = 25,
    ) -> RawDatasetPreviewResponse:
        df = session.raw_df
        total_rows = int(len(df))

        columns: list[ColumnOverview] = []
        for col in df.columns:
            col_str = str(col)
            missing_count = int(df[col].isna().sum())
            non_null_count = total_rows - missing_count
            role = (
                "target"
                if session.target_column is not None and col_str == session.target_column
                else ("ignored" if col_str in session.ignored_columns else "feature")
            )
            columns.append(
                ColumnOverview(
                    name=col_str,
                    dtype=str(df[col].dtype),
                    non_null_count=non_null_count,
                    missing_count=missing_count,
                    missing_pct=round((missing_count / total_rows) * 100.0, 2) if total_rows else 0.0,
                    unique_count=int(df[col].nunique(dropna=True)),
                    role=role,
                )
            )

        preview_df = df.head(limit).astype(object).where(pd.notna(df.head(limit)), None)
        preview_rows = preview_df.to_dict(orient="records")

        return RawDatasetPreviewResponse(
            session_id=session.session_id,
            is_synthetic=session.experiment.dataset.is_synthetic,
            disclaimer=session.experiment.dataset.disclaimer,
            random_seed=session.experiment.dataset.random_seed,
            total_rows=total_rows,
            total_columns=int(len(df.columns)),
            duplicate_rows=int(df.duplicated().sum()),
            missing_cells=int(df.isna().sum().sum()),
            columns=columns,
            preview_rows=preview_rows,
        )


session_manager = ExperimentSessionManager()
