import { X } from "lucide-react";
import { useStudioStore } from "../../store/useStudioStore";
import type { ExperimentSession, PhaseId } from "../../types/experiment";

interface InsightsPanelProps {
  session: ExperimentSession;
  selectedPhase: PhaseId;
}

interface PhaseGuidance {
  whatHappened: string;
  whyItMatters: string;
  whatToUnderstand: string;
}

const MODEL_PHASES: PhaseId[] = ["model_training", "evaluation_tuning", "live_inference"];

function buildPhaseGuidance(session: ExperimentSession, phase: PhaseId): PhaseGuidance {
  const ds = session.dataset_status;
  const latestEvent = session.recent_events[0];

  if (phase === "data_cleaning") {
    return {
      whatHappened:
        latestEvent && latestEvent.phase_id === "data_cleaning"
          ? latestEvent.message
          : `Working dataset (${ds.stage}) has ${ds.row_count} rows, ${ds.missing_cell_count} missing cells, and ${ds.duplicate_row_count} duplicates.`,
      whyItMatters:
        "Decision Tree splits minimize squared error (MSE). Duplicates leak rows across splits, inconsistent labels fracture categories, and extreme outliers distort split thresholds.",
      whatToUnderstand:
        "Every cleaning step is undoable. Modifying cleaning later automatically invalidates downstream EDA, splits, and trained models.",
    };
  }

  if (phase === "eda") {
    return {
      whatHappened: `Exploring ${ds.row_count} ${ds.stage} observations across ${ds.column_count} variables using live backend distributions and correlations.`,
      whyItMatters:
        "EDA shows which features strongly predict house prices and whether skewed distributions or uncleaned labels remain before splitting.",
      whatToUnderstand:
        "Use the Interactive Analysis Builder to compare mean vs. median for skew, and Pearson r vs. Spearman ρ for monotonic strength.",
    };
  }

  if (phase === "splitting_preprocessing") {
    return {
      whatHappened: `Separating target price and fitting training-only imputers and one-hot encoders across ${ds.row_count} ${ds.stage} rows.`,
      whyItMatters:
        "Fitting imputers or encoders before splitting leaks test-set statistics into training and inflates test scores.",
      whatToUnderstand:
        "DecisionTreeRegressor splits on rank-order thresholds, so scaling is omitted to keep split rules directly readable in real-world units.",
    };
  }

  if (phase === "feature_engineering") {
    return {
      whatHappened:
        "Creating optional ratio and bucketed domain features with zero-division and missing-value guards.",
      whyItMatters:
        "Decision trees make axis-aligned splits; explicit ratios like area_per_bedroom help capture interactions in fewer splits.",
      whatToUnderstand:
        "Adding or removing a feature refits the training-only preprocessor and invalidates any previously trained model.",
    };
  }

  if (phase === "model_training") {
    return {
      whatHappened: session.model_status.trained
        ? `Fitted DecisionTreeRegressor (depth ${session.model_status.tree_depth}, ${session.model_status.leaf_count} leaves) with Test R² = ${session.model_status.test_r2?.toFixed(3)}.`
        : "Model training is unlocked. Configure hyperparameters and fit DecisionTreeRegressor on the prepared training split.",
      whyItMatters:
        "Shallow trees generalize smoothly but may underfit; deep unconstrained trees memorize training noise and overfit.",
      whatToUnderstand:
        "Click any node in the tree to inspect its split threshold and impurity, or highlight a real test observation to trace its path.",
    };
  }

  if (phase === "evaluation_tuning") {
    return {
      whatHappened: session.model_status.trained
        ? `Evaluating DecisionTreeRegressor on held-out test records (Test R² = ${session.model_status.test_r2?.toFixed(3)}, RMSE = $${Math.round(session.model_status.test_rmse ?? 0).toLocaleString()}).`
        : "Train a model in Phase 6 to unlock evaluation.",
      whyItMatters:
        "Comparing training and testing metrics exposes overfitting immediately; residual plots reveal systematic bias across price tiers.",
      whatToUnderstand:
        "Save multiple hyperparameter configurations and activate the one with the strongest held-out test performance.",
    };
  }

  if (phase === "live_inference") {
    return {
      whatHappened:
        "Running custom property records through the exact fitted preprocessing pipeline and DecisionTreeRegressor.",
      whyItMatters:
        "Every prediction is auditable: you can trace the exact sequence of threshold splits leading to the final leaf.",
      whatToUnderstand:
        "Crossing a single split threshold shifts the prediction discontinuously—a defining property of axis-aligned decision trees.",
    };
  }

  return {
    whatHappened: ds.is_synthetic
      ? `Loaded ${ds.row_count} synthetic observations (seed ${ds.random_seed}) with ${ds.missing_cell_count} missing cells and ${ds.duplicate_row_count} exact duplicates.`
      : `Loaded ${ds.row_count} observations from "${session.experiment.dataset.name}" with ${ds.missing_cell_count} missing cells and ${ds.duplicate_row_count} exact duplicates.`,
    whyItMatters:
      "Auditing raw data before modifying it prevents blind preprocessing decisions and separates genuine feature variance from data-entry defects.",
    whatToUnderstand:
      "Click any column header in the Data Grid to inspect its distribution, or switch to Profiling Charts for full-size visualisations.",
  };
}

export function InsightsPanel({ session, selectedPhase }: InsightsPanelProps) {
  const { toggleRightPanel } = useStudioStore();
  const { dataset_status: ds, model_status: model } = session;
  const guidance = buildPhaseGuidance(session, selectedPhase);

  const showModelStatus = MODEL_PHASES.includes(selectedPhase) || model.trained;

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-lab-border bg-lab-surface lg:w-64 lg:border-l lg:border-t-0">
      <div className="flex items-center justify-between border-b border-lab-border px-3.5 py-2.5">
        <span className="text-xs font-medium text-lab-text">Insights</span>
        <button
          type="button"
          onClick={toggleRightPanel}
          className="rounded p-0.5 text-lab-dim hover:bg-lab-elevated hover:text-lab-text"
          title="Close insights panel"
          aria-label="Close insights panel"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 divide-y divide-lab-border overflow-y-auto text-xs">
        {/* Phase Guidance */}
        <section className="space-y-2.5 p-3.5">
          <div className="space-y-2 text-[11px] leading-relaxed">
            <div>
              <div className="font-medium text-lab-text">What happened</div>
              <p className="mt-0.5 text-lab-muted">{guidance.whatHappened}</p>
            </div>
            <div>
              <div className="font-medium text-lab-violet">Why it matters</div>
              <p className="mt-0.5 text-lab-muted">{guidance.whyItMatters}</p>
            </div>
            <div>
              <div className="font-medium text-lab-emerald">What to understand</div>
              <p className="mt-0.5 text-lab-muted">{guidance.whatToUnderstand}</p>
            </div>
          </div>
        </section>

        {/* Data Summary */}
        <section className="space-y-2.5 p-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium text-lab-text">Data summary</h2>
            <span className="font-mono text-[10px] text-lab-cyan">{ds.stage}</span>
          </div>

          <dl className="space-y-1.5 font-mono text-[11px] tabular-nums">
            <div className="flex justify-between">
              <dt className="text-lab-dim">Data shape</dt>
              <dd className="text-lab-text">
                {ds.row_count} × {ds.column_count}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-lab-dim">Missing cells</dt>
              <dd className={ds.missing_cell_count > 0 ? "text-lab-amber" : "text-lab-emerald"}>
                {ds.missing_cell_count}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-lab-dim">Duplicate rows</dt>
              <dd className={ds.duplicate_row_count > 0 ? "text-lab-rose" : "text-lab-emerald"}>
                {ds.duplicate_row_count}
              </dd>
            </div>
          </dl>

          <p className="text-[11px] leading-relaxed text-lab-dim">
            <span
              className={`font-medium ${ds.is_synthetic ? "text-lab-amber" : "text-lab-emerald"}`}
            >
              {ds.is_synthetic ? "Synthetic data:" : "Uploaded CSV:"}
            </span>{" "}
            {session.experiment.dataset.disclaimer}
          </p>
        </section>

        {/* Model Status — only shown in modeling phases (6-8) or once trained */}
        {showModelStatus && (
          <section className="space-y-2 p-3.5">
            <h2 className="text-xs font-medium text-lab-text">Model status</h2>
            {model.trained ? (
              <dl className="space-y-1.5 font-mono text-[11px] tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-lab-dim">Test R²</dt>
                  <dd className="font-semibold text-lab-emerald">
                    {model.test_r2?.toFixed(4) ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-lab-dim">Test RMSE</dt>
                  <dd className="text-lab-text">
                    ${Math.round(model.test_rmse ?? 0).toLocaleString()}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-lab-dim">Depth / Leaves</dt>
                  <dd className="text-lab-cyan">
                    {model.tree_depth ?? "—"} / {model.leaf_count ?? "—"}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[11px] leading-relaxed text-lab-muted">
                Ready to fit <code className="text-lab-cyan">DecisionTreeRegressor</code>. Adjust
                hyperparameters and click Train.
              </p>
            )}
          </section>
        )}
      </div>
    </aside>
  );
}
