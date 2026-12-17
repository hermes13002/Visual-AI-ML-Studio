"""In-memory experiment session manager with strict phase dependency invalidation."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

import pandas as pd

from app.core.config import settings
from app.core.exceptions import PhaseLockedError, SessionNotFoundError, StudioError
from app.schemas.cleaning_eda import CleaningHistoryEntry, CleaningOperationRequest
from app.schemas.common import (
    ExperimentMetadata,
    PHASE_ORDER,
    PhaseId,
    PhaseState,
    PhaseStatus,
)
from app.schemas.session import (
    ColumnOverview,
    DatasetStatusSummary,
    ExperimentSessionResponse,
    ModelStatusSummary,
    RawDatasetPreviewResponse,
    SessionEvent,
)
from app.schemas.evaluation_inference import CompareConfigRequest, SavedComparisonRun
from app.schemas.model_training import TrainModelRequest
from app.schemas.splitting_features import DerivedFeatureName, SplitConfigRequest
from app.services.data_cleaning import apply_cleaning_operation
from app.services.data_profiling import compute_row_quality_masks
from app.services.dataset_generator import (
    SYNTHETIC_DISCLAIMER,
    TARGET_COLUMN,
    generate_house_price_dataset,
)
from app.services.evaluation_inference import make_comparison_run
from app.services.experiment_catalog import get_experiment
from app.services.model_training import train_decision_tree_pipeline
from app.services.splitting_features import (
    apply_derived_features_to_frame,
    build_and_fit_preprocessor,
    execute_train_test_split_and_preprocess,
)

PHASE_DEFINITIONS: dict[PhaseId, tuple[str, str, bool]] = {
    PhaseId.DATA_UNDERSTANDING: (
        "Data Understanding",
        "Inspect schema, raw records, missingness, duplicates, and synthetic provenance.",
        True,
    ),
    PhaseId.DATA_CLEANING: (
        "Data Cleaning",
        "Standardise categorical labels, deduplicate rows, and address anomalies.",
        True,
    ),
    PhaseId.EDA: (
        "Exploratory Data Analysis",
        "Examine distributions, feature correlations, and price relationships.",
        True,
    ),
    PhaseId.SPLITTING_PREPROCESSING: (
        "Splitting & Preprocessing",
        "Split train/test before fitting training-only imputers and one-hot encoders.",
        True,
    ),
    PhaseId.FEATURE_ENGINEERING: (
        "Feature Engineering",
        "Create interpretable domain features and inspect their signal.",
        True,
    ),
    PhaseId.MODEL_TRAINING: (
        "Model Training",
        "Fit DecisionTreeRegressor and inspect the extracted tree structure.",
        True,
    ),
    PhaseId.EVALUATION_TUNING: (
        "Evaluation & Tuning",
        "Evaluate residuals, compare train/test metrics, and sweep hyperparameters.",
        True,
    ),
    PhaseId.LIVE_INFERENCE: (
        "Live Inference",
        "Predict house prices for custom inputs and trace the exact decision path.",
        True,
    ),
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class ExperimentSession:
    session_id: str
    experiment_code: str
    experiment: ExperimentMetadata
    created_at: datetime
    updated_at: datetime
    raw_df: pd.DataFrame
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
        """Return the furthest available (or last completed) phase."""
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
    """Thread-safe-enough in-memory store for single-process PoC experiment sessions."""

    def __init__(self) -> None:
        self._sessions: dict[str, ExperimentSession] = {}
        self._session_counter: int = 0

    def create_session(self, experiment_id: str) -> ExperimentSession:
        experiment = get_experiment(experiment_id)
        now = _utc_now()
        self._session_counter += 1
        experiment_code = f"EXP-{self._session_counter:03d}"
        raw_df = generate_house_price_dataset(
            total_rows=experiment.dataset.record_count,
            seed=experiment.dataset.random_seed,
        )
        statuses = {
            phase_id: (
                PhaseStatus.AVAILABLE
                if phase_id == PhaseId.DATA_UNDERSTANDING
                else PhaseStatus.LOCKED
            )
            for phase_id in PHASE_ORDER
        }
        session = ExperimentSession(
            session_id=uuid4().hex[:12],
            experiment_code=experiment_code,
            experiment=experiment,
            created_at=now,
            updated_at=now,
            raw_df=raw_df,
            phase_statuses=statuses,
            events=[
                SessionEvent(
                    timestamp=now,
                    phase_id=PhaseId.DATA_UNDERSTANDING,
                    event_type="session_created",
                    message=(
                        f"Initialized synthetic dataset ({len(raw_df)} rows, "
                        f"seed={experiment.dataset.random_seed})."
                    ),
                )
            ],
        )
        self._sessions[session.session_id] = session
        return session

    def get_session(self, session_id: str) -> ExperimentSession:
        session = self._sessions.get(session_id)
        if session is None:
            raise SessionNotFoundError(session_id)
        return session

    def reset_session(self, session_id: str) -> ExperimentSession:
        existing = self.get_session(session_id)
        now = _utc_now()
        existing.raw_df = generate_house_price_dataset(
            total_rows=existing.experiment.dataset.record_count,
            seed=existing.experiment.dataset.random_seed,
        )
        existing.phase_statuses = {
            phase_id: (
                PhaseStatus.AVAILABLE
                if phase_id == PhaseId.DATA_UNDERSTANDING
                else PhaseStatus.LOCKED
            )
            for phase_id in PHASE_ORDER
        }
        existing.phase_artifacts.clear()
        existing.cleaned_df = None
        existing.cleaning_history.clear()
        existing.cleaning_snapshots.clear()
        existing.split_bundle = None
        existing.engineered_bundle = None
        existing.trained_model = None
        existing.saved_runs.clear()
        existing.saved_run_bundles.clear()
        existing.model_summary = ModelStatusSummary()
        existing.updated_at = now
        existing.events = [
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.DATA_UNDERSTANDING,
                event_type="session_reset",
                message="Experiment reset to initial synthetic dataset state.",
                invalidated_phases=list(PHASE_ORDER[1:]),
            )
        ]
        return existing

    def ensure_phase_accessible(self, session: ExperimentSession, phase_id: PhaseId) -> None:
        """Raise PhaseLockedError if the requested phase is currently locked."""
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
        """Mark a phase completed, unlock the immediate next phase, and invalidate downstream state.

        If an earlier phase was already completed and is modified/re-executed, every
        downstream phase (> phase_id) has its artifacts cleared and statuses reset so
        no stale metrics, splits, or models can survive upstream changes.
        """
        self.ensure_phase_accessible(session, phase_id)

        phase_idx = PHASE_ORDER.index(phase_id)
        was_previously_completed = session.phase_statuses[phase_id] == PhaseStatus.COMPLETED

        session.phase_statuses[phase_id] = PhaseStatus.COMPLETED
        if artifact is not None:
            session.phase_artifacts[phase_id] = artifact

        invalidated: list[PhaseId] = []
        if was_previously_completed:
            invalidated = self._invalidate_downstream(session, phase_idx)

        # Unlock the immediate next phase if one exists
        if phase_idx + 1 < len(PHASE_ORDER):
            next_phase = PHASE_ORDER[phase_idx + 1]
            if session.phase_statuses[next_phase] == PhaseStatus.LOCKED:
                session.phase_statuses[next_phase] = PhaseStatus.AVAILABLE

        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=phase_id,
                event_type="phase_updated" if invalidated else "phase_completed",
                message=reason or f"Completed {PHASE_DEFINITIONS[phase_id][0]}.",
                invalidated_phases=invalidated,
            )
        )
        return invalidated

    def apply_cleaning_step(
        self,
        session: ExperimentSession,
        req: CleaningOperationRequest,
    ) -> CleaningHistoryEntry:
        """Apply a cleaning operation to the session's working DataFrame and record undo state."""
        self.ensure_phase_accessible(session, PhaseId.DATA_CLEANING)

        previous_snapshot = session.cleaned_df.copy() if session.cleaned_df is not None else None
        base_df = session.cleaned_df if session.cleaned_df is not None else session.raw_df

        updated_df, entry = apply_cleaning_operation(base_df, req)
        session.cleaning_snapshots.append(previous_snapshot)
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
        """Undo the most recent cleaning operation and restore the previous DataFrame snapshot."""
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
        """Run leakage-safe train/test split and training-only preprocessing."""
        self.ensure_phase_accessible(session, PhaseId.SPLITTING_PREPROCESSING)
        _, active_df = session.active_dataframe()

        bundle = execute_train_test_split_and_preprocess(active_df, config)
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
                f"seed={config.random_seed}, shuffle={config.shuffle}) and fitted training-only preprocessor."
            ),
        )
        return bundle

    def ensure_engineered_bundle(self, session: ExperimentSession) -> dict[str, Any]:
        """Return the active engineered feature bundle, initializing from split_bundle if needed."""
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
        fitted = build_and_fit_preprocessor(X_train_fe, X_test_fe)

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
        """Add or remove a derived feature, refit preprocessor on train only, and invalidate downstream."""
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

    def train_model(
        self,
        session: ExperimentSession,
        params: TrainModelRequest,
    ) -> dict[str, Any]:
        """Train (or retrain) DecisionTreeRegressor inside a full sklearn Pipeline."""
        self.ensure_phase_accessible(session, PhaseId.MODEL_TRAINING)
        engineered_bundle = self.ensure_engineered_bundle(session)

        trained_bundle = train_decision_tree_pipeline(
            engineered_bundle=engineered_bundle,
            params=params,
        )
        session.trained_model = trained_bundle
        algo_label = trained_bundle["algorithm_label"]
        session.model_summary = ModelStatusSummary(
            trained=True,
            algorithm=algo_label,
            train_r2=trained_bundle["train_r2"],
            test_r2=trained_bundle["test_r2"],
            test_rmse=trained_bundle["test_rmse"],
            tree_depth=trained_bundle["tree_depth"],
            leaf_count=trained_bundle["leaf_count"],
        )

        if params.algorithm == "linear_regression":
            detail = f"intercept=${trained_bundle['intercept']:,.0f}, {len(trained_bundle['coefficients'])} coefs"
        elif params.algorithm == "random_forest":
            detail = f"{trained_bundle['n_estimators']} trees, avg depth={trained_bundle['tree_depth']}"
        else:
            detail = f"depth={trained_bundle['tree_depth']}, leaves={trained_bundle['leaf_count']}, criterion={params.criterion}"

        self.complete_phase(
            session,
            PhaseId.MODEL_TRAINING,
            artifact={
                "algorithm": params.algorithm,
                "algorithm_label": algo_label,
                "hyperparameters": params.model_dump(),
                "tree_depth": trained_bundle["tree_depth"],
                "node_count": trained_bundle["node_count"],
                "leaf_count": trained_bundle["leaf_count"],
                "test_r2": trained_bundle["test_r2"],
            },
            reason=(
                f"Trained {algo_label} ({detail}, "
                f"test R²={trained_bundle['test_r2']:.3f}) in {trained_bundle['training_duration_ms']:.1f} ms."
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
        session.model_summary = ModelStatusSummary(
            trained=True,
            algorithm=bundle.get("algorithm_label", "DecisionTreeRegressor"),
            train_r2=bundle["train_r2"],
            test_r2=bundle["test_r2"],
            test_rmse=bundle["test_rmse"],
            tree_depth=bundle["tree_depth"],
            leaf_count=bundle["leaf_count"],
        )
        self._sync_active_run_flags(session)
        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.EVALUATION_TUNING,
                event_type="model_activated",
                message=f"Activated model configuration '{label}' (Test R²={bundle['test_r2']:.3f}).",
            )
        )

    def _invalidate_downstream(self, session: ExperimentSession, changed_idx: int) -> list[PhaseId]:
        """Clear all state and lock/reset phases strictly after changed_idx."""
        invalidated: list[PhaseId] = []
        for idx in range(changed_idx + 1, len(PHASE_ORDER)):
            downstream_id = PHASE_ORDER[idx]
            had_state = (
                session.phase_statuses[downstream_id] != PhaseStatus.LOCKED
                or downstream_id in session.phase_artifacts
            )
            session.phase_artifacts.pop(downstream_id, None)
            # Immediate next phase stays AVAILABLE; everything beyond becomes LOCKED
            session.phase_statuses[downstream_id] = (
                PhaseStatus.AVAILABLE if idx == changed_idx + 1 else PhaseStatus.LOCKED
            )
            if had_state:
                invalidated.append(downstream_id)

            # Clear typed session bundles corresponding to downstream phases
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
                session.model_summary = ModelStatusSummary()

        return invalidated

    def apply_cleaning_step(
        self,
        session: ExperimentSession,
        req: CleaningOperationRequest,
    ) -> CleaningHistoryEntry:
        """Apply a cleaning operation to the session's working DataFrame and record undo state."""
        self.ensure_phase_accessible(session, PhaseId.DATA_CLEANING)

        previous_snapshot = session.cleaned_df.copy() if session.cleaned_df is not None else None
        base_df = session.cleaned_df if session.cleaned_df is not None else session.raw_df

        updated_df, entry = apply_cleaning_operation(base_df, req)
        session.cleaning_snapshots.append(previous_snapshot)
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
        """Undo the most recent cleaning operation and restore the previous DataFrame snapshot."""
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
        """Run leakage-safe train/test split and training-only preprocessing."""
        self.ensure_phase_accessible(session, PhaseId.SPLITTING_PREPROCESSING)
        _, active_df = session.active_dataframe()

        bundle = execute_train_test_split_and_preprocess(active_df, config)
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
                f"seed={config.random_seed}, shuffle={config.shuffle}) and fitted training-only preprocessor."
            ),
        )
        return bundle

    def ensure_engineered_bundle(self, session: ExperimentSession) -> dict[str, Any]:
        """Return the active engineered feature bundle, initializing from split_bundle if needed."""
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
        fitted = build_and_fit_preprocessor(X_train_fe, X_test_fe)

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
        """Add or remove a derived feature, refit preprocessor on train only, and invalidate downstream."""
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

    def train_model(
        self,
        session: ExperimentSession,
        params: TrainModelRequest,
    ) -> dict[str, Any]:
        """Train (or retrain) DecisionTreeRegressor inside a full sklearn Pipeline."""
        self.ensure_phase_accessible(session, PhaseId.MODEL_TRAINING)
        engineered_bundle = self.ensure_engineered_bundle(session)

        trained_bundle = train_decision_tree_pipeline(
            engineered_bundle=engineered_bundle,
            params=params,
        )
        session.trained_model = trained_bundle
        algo_label = trained_bundle["algorithm_label"]
        session.model_summary = ModelStatusSummary(
            trained=True,
            algorithm=algo_label,
            train_r2=trained_bundle["train_r2"],
            test_r2=trained_bundle["test_r2"],
            test_rmse=trained_bundle["test_rmse"],
            tree_depth=trained_bundle["tree_depth"],
            leaf_count=trained_bundle["leaf_count"],
        )

        if params.algorithm == "linear_regression":
            detail = f"intercept=${trained_bundle['intercept']:,.0f}, {len(trained_bundle['coefficients'])} coefs"
        elif params.algorithm == "random_forest":
            detail = f"{trained_bundle['n_estimators']} trees, avg depth={trained_bundle['tree_depth']}"
        else:
            detail = f"depth={trained_bundle['tree_depth']}, leaves={trained_bundle['leaf_count']}, criterion={params.criterion}"

        self.complete_phase(
            session,
            PhaseId.MODEL_TRAINING,
            artifact={
                "algorithm": params.algorithm,
                "algorithm_label": algo_label,
                "hyperparameters": params.model_dump(),
                "tree_depth": trained_bundle["tree_depth"],
                "node_count": trained_bundle["node_count"],
                "leaf_count": trained_bundle["leaf_count"],
                "test_r2": trained_bundle["test_r2"],
            },
            reason=(
                f"Trained {algo_label} ({detail}, "
                f"test R²={trained_bundle['test_r2']:.3f}) in {trained_bundle['training_duration_ms']:.1f} ms."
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
        session.model_summary = ModelStatusSummary(
            trained=True,
            algorithm=bundle.get("algorithm_label", "DecisionTreeRegressor"),
            train_r2=bundle["train_r2"],
            test_r2=bundle["test_r2"],
            test_rmse=bundle["test_rmse"],
            tree_depth=bundle["tree_depth"],
            leaf_count=bundle["leaf_count"],
        )
        self._sync_active_run_flags(session)
        now = _utc_now()
        session.updated_at = now
        session.events.append(
            SessionEvent(
                timestamp=now,
                phase_id=PhaseId.EVALUATION_TUNING,
                event_type="model_activated",
                message=f"Activated model configuration '{label}' (Test R²={bundle['test_r2']:.3f}).",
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
            is_synthetic=True,
            random_seed=session.experiment.dataset.random_seed,
        )

        return ExperimentSessionResponse(
            session_id=session.session_id,
            experiment_code=session.experiment_code,
            experiment=session.experiment,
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
            missing_count = int(df[col].isna().sum())
            non_null_count = total_rows - missing_count
            columns.append(
                ColumnOverview(
                    name=str(col),
                    dtype=str(df[col].dtype),
                    non_null_count=non_null_count,
                    missing_count=missing_count,
                    missing_pct=round((missing_count / total_rows) * 100.0, 2) if total_rows else 0.0,
                    unique_count=int(df[col].nunique(dropna=True)),
                    role="target" if col == TARGET_COLUMN else "feature",
                )
            )

        # Convert NaN to None so JSON serialization is strict RFC 8259 compliant
        preview_df = df.head(limit).astype(object).where(pd.notna(df.head(limit)), None)
        preview_rows = preview_df.to_dict(orient="records")

        return RawDatasetPreviewResponse(
            session_id=session.session_id,
            is_synthetic=True,
            disclaimer=SYNTHETIC_DISCLAIMER,
            random_seed=settings.default_random_seed,
            total_rows=total_rows,
            total_columns=int(len(df.columns)),
            duplicate_rows=int(df.duplicated().sum()),
            missing_cells=int(df.isna().sum().sum()),
            columns=columns,
            preview_rows=preview_rows,
        )


session_manager = ExperimentSessionManager()

