import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  Layers,
  MinusCircle,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  addDerivedFeature,
  completeFeatureEngineeringPhase,
  fetchFeatureEngineeringState,
  fetchFeaturePreview,
  removeDerivedFeature,
} from "../../../api/splittingFeatures";
import type { ExperimentSession } from "../../../types/experiment";
import type { DerivedFeatureName } from "../../../types/splittingFeatures";
import { ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { formatVisibleWhitespace } from "../../../utils/formatters";

interface FeatureEngineeringPhaseProps {
  session: ExperimentSession;
  onNavigateNext?: () => void;
}

export function FeatureEngineeringPhase({
  session,
  onNavigateNext,
}: FeatureEngineeringPhaseProps) {
  const queryClient = useQueryClient();
  const [previewTarget, setPreviewTarget] = useState<DerivedFeatureName>("area_per_bedroom");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["features-state", session.session_id],
    queryFn: () => fetchFeatureEngineeringState(session.session_id),
  });

  const { data: preview, isFetching: loadingPreview } = useQuery({
    queryKey: ["feature-preview", session.session_id, previewTarget],
    queryFn: () => fetchFeaturePreview(session.session_id, previewTarget),
    enabled: Boolean(data),
  });

  const addMutation = useMutation({
    mutationFn: (featureName: DerivedFeatureName) =>
      addDerivedFeature(session.session_id, featureName),
    onSuccess: (res) => {
      queryClient.setQueryData(["features-state", session.session_id], res);
      queryClient.setQueryData(["session", session.session_id], res.session);
      queryClient.invalidateQueries({ queryKey: ["feature-preview", session.session_id] });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (featureName: DerivedFeatureName) =>
      removeDerivedFeature(session.session_id, featureName),
    onSuccess: (res) => {
      queryClient.setQueryData(["features-state", session.session_id], res);
      queryClient.setQueryData(["session", session.session_id], res.session);
      queryClient.invalidateQueries({ queryKey: ["feature-preview", session.session_id] });
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeFeatureEngineeringPhase(session.session_id),
    onSuccess: (updatedSession) => {
      queryClient.setQueryData(["session", session.session_id], updatedSession);
    },
  });

  const phaseState = session.phases.find((p) => p.id === "feature_engineering");
  const isCompleted = phaseState?.status === "completed";
  const isBusy = addMutation.isPending || removeMutation.isPending;

  if (isLoading) {
    return <LoadingState label="Loading feature engineering workspace..." />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load Feature Engineering"
        message={error instanceof Error ? error.message : "Backend request failed"}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-lab-border pb-4">
        <div className="max-w-2xl">
          <div className="font-mono text-[11px] text-lab-muted">
            <span className="text-lab-cyan">Phase 05</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className={isCompleted ? "text-lab-emerald" : "text-lab-muted"}>
              {isCompleted ? "Completed" : "In progress"}
            </span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className="text-lab-violet">
              {data.active_derived_features.length} derived · {data.encoded_feature_count} model
              inputs
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-lab-text">
            Feature Engineering
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-lab-muted">
            Preview derived domain features on the training split before adding them. Every added
            feature is computed independently on train and test splits and refitted into the
            training-only preprocessor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
              isCompleted
                ? "border border-lab-emerald/40 bg-lab-emerald/10 text-lab-emerald hover:bg-lab-emerald/20"
                : "bg-lab-cyan text-lab-bg hover:bg-cyan-300"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {completeMutation.isPending
              ? "Saving..."
              : isCompleted
                ? "Completed"
                : "Complete Phase 5"}
          </button>

          {isCompleted && onNavigateNext && (
            <button
              type="button"
              onClick={onNavigateNext}
              className="rounded-lg border border-lab-cyan/40 bg-lab-cyan/10 px-3.5 py-2 text-xs font-semibold text-lab-cyan hover:bg-lab-cyan/20"
            >
              Proceed to Model Training →
            </button>
          )}
        </div>
      </div>

      {/* Derived Feature Catalog + Preview Panel */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Derived Feature Catalog */}
        <section className="space-y-3 xl:col-span-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
              Derived Feature Catalog
            </h3>
          </div>

          {data.catalog.map((item) => {
            const isPreviewed = previewTarget === item.name;
            return (
              <div
                key={item.name}
                className={`rounded-lg border p-4 transition-colors ${
                  isPreviewed
                    ? "border-lab-cyan/50 bg-lab-surface"
                    : "border-lab-border bg-lab-surface/80 hover:border-lab-borderStrong"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-lab-text">
                        {item.name}
                      </span>
                      <StatusBadge tone={item.kind === "numeric" ? "cyan" : "violet"}>
                        {item.kind}
                      </StatusBadge>
                      {item.is_active && <StatusBadge tone="emerald">IN MODEL</StatusBadge>}
                    </div>
                    <p className="mt-1 text-xs text-lab-muted">{item.description}</p>
                    <code className="mt-1.5 inline-block rounded bg-lab-bg px-2 py-0.5 font-mono text-[10px] text-lab-cyan">
                      {item.formula}
                    </code>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewTarget(item.name)}
                      className="inline-flex items-center gap-1 rounded-md border border-lab-borderStrong bg-lab-elevated px-2.5 py-1.5 text-[11px] font-medium text-lab-muted hover:border-lab-cyan/50 hover:text-lab-cyan"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </button>

                    {item.is_active ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => removeMutation.mutate(item.name)}
                        className="inline-flex items-center gap-1 rounded-md border border-lab-rose/40 bg-lab-rose/10 px-2.5 py-1.5 text-[11px] font-medium text-lab-rose hover:bg-lab-rose/20 disabled:opacity-50"
                      >
                        <MinusCircle className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => addMutation.mutate(item.name)}
                        className="inline-flex items-center gap-1 rounded-md border border-lab-emerald/40 bg-lab-emerald/10 px-2.5 py-1.5 text-[11px] font-medium text-lab-emerald hover:bg-lab-emerald/20 disabled:opacity-50"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Add
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 flex items-start gap-1.5 text-[10px] text-lab-dim">
                  <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-lab-emerald" />
                  <span>{item.guard_rule}</span>
                </div>
              </div>
            );
          })}
        </section>

        {/* Right: Live Feature Preview Panel */}
        <section className="rounded-lg border border-lab-border bg-lab-surface p-4 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-lab-border pb-3">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-lab-violet" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
                Pre-Application Preview: <code className="text-lab-cyan">{previewTarget}</code>
              </h3>
            </div>
            {loadingPreview && (
              <span className="font-mono text-[10px] text-lab-cyan">Computing preview...</span>
            )}
          </div>

          {preview && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded border border-lab-border bg-lab-bg/70 p-2.5 font-mono text-[11px]">
                  <div className="text-[9px] uppercase text-lab-dim">Valid Train Rows</div>
                  <div className="mt-0.5 font-semibold text-lab-emerald tabular-nums">
                    {preview.valid_count} / {preview.total_train_rows}
                  </div>
                </div>
                <div className="rounded border border-lab-border bg-lab-bg/70 p-2.5 font-mono text-[11px]">
                  <div className="text-[9px] uppercase text-lab-dim">Guarded (Zero/NaN)</div>
                  <div className="mt-0.5 font-semibold text-lab-amber tabular-nums">
                    {preview.guarded_count}
                  </div>
                </div>
                <div className="rounded border border-lab-border bg-lab-bg/70 p-2.5 font-mono text-[11px]">
                  <div className="text-[9px] uppercase text-lab-dim">
                    {preview.correlation_with_price !== null ? "Corr w/ Price" : "Categories"}
                  </div>
                  <div className="mt-0.5 font-semibold text-lab-cyan tabular-nums">
                    {preview.correlation_with_price !== null
                      ? `r = ${preview.correlation_with_price.toFixed(3)}`
                      : preview.category_counts?.length ?? 0}
                  </div>
                </div>
              </div>

              {/* Numeric summary or Category avg price breakdown */}
              {preview.numeric_summary && (
                <div className="grid grid-cols-5 gap-2 font-mono text-[10px]">
                  {Object.entries(preview.numeric_summary).map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded border border-lab-border/80 bg-lab-elevated/40 px-2 py-1.5 text-center"
                    >
                      <div className="uppercase text-lab-dim">{k}</div>
                      <div className="mt-0.5 font-semibold text-lab-text tabular-nums">
                        {v.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {preview.category_counts && (
                <div className="rounded-md border border-lab-border">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="border-b border-lab-border bg-lab-elevated/50 text-[10px] text-lab-muted">
                      <tr>
                        <th className="px-3 py-1.5">Category</th>
                        <th className="px-3 py-1.5 text-right">Train Count</th>
                        <th className="px-3 py-1.5 text-right">Avg Train Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lab-border/60 tabular-nums">
                      {preview.category_counts.map((c) => (
                        <tr key={c.category}>
                          <td className="px-3 py-1.5 text-lab-text">{c.category}</td>
                          <td className="px-3 py-1.5 text-right text-lab-muted">{c.count}</td>
                          <td className="px-3 py-1.5 text-right text-lab-cyan">
                            ${c.avg_price.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Sample Input -> Derived Value rows */}
              <div>
                <div className="mb-1.5 font-mono text-[10px] uppercase text-lab-dim">
                  Sample Training Rows (Inputs → Derived Value)
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border border-lab-border">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="sticky top-0 border-b border-lab-border bg-lab-elevated text-[10px] text-lab-muted">
                      <tr>
                        <th className="px-2.5 py-1.5">#</th>
                        {preview.feature.source_columns.map((col) => (
                          <th key={col} className="px-2.5 py-1.5">
                            {col}
                          </th>
                        ))}
                        <th className="px-2.5 py-1.5 text-lab-cyan">{preview.feature.name}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lab-border/60 tabular-nums">
                      {preview.samples.map((s) => (
                        <tr key={s.row_index}>
                          <td className="px-2.5 py-1.5 text-lab-dim">{s.row_index}</td>
                          {preview.feature.source_columns.map((col) => (
                            <td key={col} className="px-2.5 py-1.5 text-lab-muted">
                              {s.inputs[col] === null ? "NULL" : String(s.inputs[col])}
                            </td>
                          ))}
                          <td className="px-2.5 py-1.5 font-semibold text-lab-cyan">
                            {s.derived_value === null ? (
                              <span className="text-lab-amber">GUARDED (NaN)</span>
                            ) : (
                              String(s.derived_value)
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Active Encoded Model Input Matrix Summary */}
      <section className="rounded-lg border border-lab-border bg-lab-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-lab-emerald" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
              Active Model Input Matrix ({data.encoded_feature_count} Encoded Columns)
            </h3>
          </div>
          <span className="font-mono text-[11px] text-lab-muted tabular-nums">
            X_train: {data.train_shape[0]}×{data.train_shape[1]} · X_test: {data.test_shape[0]}×
            {data.test_shape[1]}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {data.encoded_feature_names.map((name) => {
            const isDerived = data.active_derived_features.some(
              (d) => name === d || name.startsWith(`${d}_`),
            );
            return (
              <StatusBadge key={name} tone={isDerived ? "emerald" : "slate"}>
                {formatVisibleWhitespace(name)}
              </StatusBadge>
            );
          })}
        </div>
      </section>
    </div>
  );
}

