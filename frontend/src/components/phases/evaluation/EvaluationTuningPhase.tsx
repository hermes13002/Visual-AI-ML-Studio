import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  BarChart3,
  BookmarkPlus,
  CheckCircle2,
  GitCompare,
  Play,
  Trash2,
} from "lucide-react";
import {
  activateSavedRun,
  compareHyperparameterConfig,
  completeEvaluationPhase,
  deleteSavedRun,
  fetchEvaluationOverview,
  saveCurrentComparisonRun,
} from "../../../api/evaluationInference";
import type { ExperimentSession } from "../../../types/experiment";
import type { AlgorithmType, TreeCriterion } from "../../../types/modelTraining";
import { EmptyState, ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";

interface EvaluationTuningPhaseProps {
  session: ExperimentSession;
  onNavigateToInference: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "8px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

export function EvaluationTuningPhase({
  session,
  onNavigateToInference,
}: EvaluationTuningPhaseProps) {
  const queryClient = useQueryClient();

  const [compareAlgo, setCompareAlgo] = useState<AlgorithmType>("random_forest");
  const [label, setLabel] = useState("");
  const [maxDepth, setMaxDepth] = useState(6);
  const [minSamplesSplit, setMinSamplesSplit] = useState(4);
  const [minSamplesLeaf, setMinSamplesLeaf] = useState(2);
  const criterion: TreeCriterion = "squared_error";
  const [nEstimators, setNEstimators] = useState(50);
  const [alpha, setAlpha] = useState(1.0);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["evaluation-overview", session.session_id],
    queryFn: () => fetchEvaluationOverview(session.session_id),
  });

  const syncEval = (updated: { session: ExperimentSession }) => {
    queryClient.setQueryData(["evaluation-overview", session.session_id], updated);
    queryClient.setQueryData(["session", session.session_id], updated.session);
    queryClient.invalidateQueries({ queryKey: ["model-state", session.session_id] });
  };

  const saveCurrentMutation = useMutation({
    mutationFn: () => saveCurrentComparisonRun(session.session_id),
    onSuccess: syncEval,
  });

  const compareMutation = useMutation({
    mutationFn: () =>
      compareHyperparameterConfig(session.session_id, {
        label: label.trim() || null,
        parameters: {
          algorithm: compareAlgo,
          max_depth: maxDepth,
          min_samples_split: minSamplesSplit,
          min_samples_leaf: minSamplesLeaf,
          criterion,
          random_state: 42,
          n_estimators: nEstimators,
          fit_intercept: true,
          alpha,
        },
        activate: false,
      }),
    onSuccess: (res) => {
      setLabel("");
      syncEval(res);
    },
  });

  const activateMutation = useMutation({
    mutationFn: (runId: string) => activateSavedRun(session.session_id, runId),
    onSuccess: syncEval,
  });

  const deleteMutation = useMutation({
    mutationFn: (runId: string) => deleteSavedRun(session.session_id, runId),
    onSuccess: syncEval,
  });

  const completeMutation = useMutation({
    mutationFn: () => completeEvaluationPhase(session.session_id),
    onSuccess: (updatedSession) => {
      queryClient.setQueryData(["session", session.session_id], updatedSession);
    },
  });

  const phaseState = session.phases.find((p) => p.id === "evaluation_tuning");
  const isCompleted = phaseState?.status === "completed";

  if (isLoading) {
    return <LoadingState label="Computing train/test evaluation metrics and residuals..." />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Model evaluation unavailable"
        message={
          error instanceof Error
            ? error.message
            : "Train a model in Phase 6 before evaluating."
        }
        onRetry={() => refetch()}
      />
    );
  }

  const metricBarData = [
    { metric: "MAE ($)", Train: data.train_metrics.mae, Test: data.test_metrics.mae },
    { metric: "RMSE ($)", Train: data.train_metrics.rmse, Test: data.test_metrics.rmse },
  ];

  const topImportances = data.feature_importances.filter((f) => f.importance > 0).slice(0, 10);

  return (
    <div className="space-y-5">
      {/* Phase Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-lab-border pb-4">
        <div className="max-w-2xl">
          <div className="font-mono text-[11px] text-lab-muted">
            <span className="text-lab-cyan">Phase 07</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className={isCompleted ? "text-lab-emerald" : "text-lab-muted"}>
              {isCompleted ? "Completed" : "In progress"}
            </span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className="text-lab-violet">
              {data.algorithm_label}
              {data.algorithm !== "linear_regression" &&
                ` · Depth ${data.tree_depth} · ${data.leaf_count.toLocaleString()} leaves`}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-lab-text">
            Model Evaluation &amp; Cross-Algorithm Comparison
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-lab-muted">{data.fit_diagnosis}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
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
                : "Complete Phase 7"}
          </button>

          {isCompleted && (
            <button
              type="button"
              onClick={onNavigateToInference}
              className="rounded-xl border border-lab-cyan/40 bg-lab-cyan/10 px-3.5 py-2 text-xs font-semibold text-lab-cyan hover:bg-lab-cyan/20"
            >
              Proceed to Live Inference →
            </button>
          )}
        </div>
      </div>

      {/* Train vs Test Metrics Strip (MAE, MSE, RMSE, R2) */}
      <div className="grid grid-cols-1 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        {[
          {
            name: "R² score",
            train: data.train_metrics.r2.toFixed(4),
            test: data.test_metrics.r2.toFixed(4),
            accent: "text-lab-emerald",
          },
          {
            name: "RMSE",
            train: `$${Math.round(data.train_metrics.rmse).toLocaleString()}`,
            test: `$${Math.round(data.test_metrics.rmse).toLocaleString()}`,
            accent: "text-lab-cyan",
          },
          {
            name: "MAE",
            train: `$${Math.round(data.train_metrics.mae).toLocaleString()}`,
            test: `$${Math.round(data.test_metrics.mae).toLocaleString()}`,
            accent: "text-lab-violet",
          },
          {
            name: "MSE",
            train: data.train_metrics.mse.toExponential(2),
            test: data.test_metrics.mse.toExponential(2),
            accent: "text-lab-amber",
          },
        ].map((m) => (
          <div key={m.name} className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-lab-dim">{m.name}</div>
            <div className="mt-1.5 flex items-baseline justify-between font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-lab-muted">Test</div>
                <div className={`text-lg font-semibold ${m.accent}`}>{m.test}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-lab-dim">Train</div>
                <div className="text-sm font-medium text-lab-muted">{m.train}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Row 1: Actual vs Predicted + Residual Distribution */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-lab-text">
              Actual vs. predicted price (test set)
            </h3>
            <span className="font-mono text-[10px] text-lab-dim">
              n = {data.actual_vs_predicted.length} test rows
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 16, bottom: 12, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                <XAxis
                  type="number"
                  dataKey="actual"
                  name="Actual"
                  tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <YAxis
                  type="number"
                  dataKey="predicted"
                  name="Predicted"
                  tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number, name: string) => [`$${Math.round(v).toLocaleString()}`, name]}
                />
                <Scatter data={data.actual_vs_predicted} fill="#22d3ee" fillOpacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-lab-text">
              Residual distribution (actual − predicted)
            </h3>
            <span className="font-mono text-[10px] text-lab-dim">Centered near $0 is ideal</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.residual_histogram} margin={{ top: 8, right: 8, left: -12, bottom: 26 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                <XAxis
                  dataKey="bin_label"
                  angle={-26}
                  textAnchor="end"
                  height={48}
                  interval={0}
                  tick={{ fill: "#94a3b8", fontSize: 9, fontFamily: "JetBrains Mono" }}
                />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                <Bar dataKey="count" fill="#818cf8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: Prediction Errors Scatter + Train vs Test Error Bar + Feature Importance */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="rounded-xl border border-lab-border bg-lab-surface p-4 xl:col-span-5">
          <h3 className="mb-3 text-xs font-semibold text-lab-text">
            Prediction errors vs. predicted price
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 14, bottom: 10, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                <XAxis
                  type="number"
                  dataKey="predicted"
                  name="Predicted"
                  tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <YAxis
                  type="number"
                  dataKey="residual"
                  name="Residual"
                  tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <ReferenceLine y={0} stroke="#34d399" strokeDasharray="4 4" />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: number, name: string) => [`$${Math.round(v).toLocaleString()}`, name]}
                />
                <Scatter data={data.actual_vs_predicted} fill="#fbbf24" fillOpacity={0.72} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-lab-border bg-lab-surface p-4 xl:col-span-3">
          <div className="mb-3 flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-lab-cyan" />
            <h3 className="text-xs font-semibold text-lab-text">Train vs. test error</h3>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metricBarData} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                <XAxis dataKey="metric" tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                <YAxis
                  tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={BAR_CURSOR}
                  formatter={(v: number) => [`$${Math.round(v).toLocaleString()}`, ""]}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="Train" fill="#22d3ee" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Test" fill="#fb7185" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-lab-border bg-lab-surface p-4 xl:col-span-4">
          <div className="mb-3 flex items-center gap-1.5">
            <BarChart3 className="h-3.5 w-3.5 text-lab-violet" />
            <h3 className="text-xs font-semibold text-lab-text">Feature importance</h3>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topImportances}
                layout="vertical"
                margin={{ top: 4, right: 12, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
                  tick={{ fill: "#94a3b8", fontSize: 9, fontFamily: "JetBrains Mono" }}
                />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={118}
                  tick={{ fill: "#cbd5e1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={BAR_CURSOR}
                  formatter={(v: number) => [`${(v * 100).toFixed(2)}%`, "Importance"]}
                />
                <Bar dataKey="importance" fill="#818cf8" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Multi-Algorithm & Hyperparameter Comparison Lab */}
      <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold text-lab-text">
              Model &amp; hyperparameter comparison lab ({data.saved_runs.length}/8 saved)
            </h3>
          </div>

          <button
            type="button"
            disabled={saveCurrentMutation.isPending || data.saved_runs.length >= 8}
            onClick={() => saveCurrentMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-lab-cyan/40 bg-lab-cyan/10 px-3 py-1.5 text-xs font-medium text-lab-cyan hover:bg-lab-cyan/20 disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save Active Model
          </button>
        </div>

        {/* Quick Compare New Configuration Form */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="block font-mono text-[10px] text-lab-muted">Algorithm</label>
            <select
              value={compareAlgo}
              onChange={(e) => setCompareAlgo(e.target.value as AlgorithmType)}
              className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
            >
              <option value="decision_tree">Decision Tree</option>
              <option value="linear_regression">Linear / Ridge</option>
              <option value="random_forest">Random Forest</option>
            </select>
          </div>

          <div>
            <label className="block font-mono text-[10px] text-lab-muted">Label (optional)</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. RF 50 trees"
              className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 text-xs text-lab-text placeholder:text-lab-dim"
            />
          </div>

          {compareAlgo === "linear_regression" ? (
            <div className="lg:col-span-3">
              <div className="flex items-center justify-between font-mono text-[10px] text-lab-muted">
                <span>L2 penalty (alpha)</span>
                <span className="text-lab-cyan tabular-nums">
                  {alpha === 0 ? "0 (OLS)" : alpha.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="mt-2.5 w-full accent-cyan-400"
              />
            </div>
          ) : (
            <>
              {compareAlgo === "random_forest" ? (
                <div>
                  <label className="block font-mono text-[10px] text-lab-muted">
                    n_estimators ({nEstimators})
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={150}
                    step={5}
                    value={nEstimators}
                    onChange={(e) => setNEstimators(Number(e.target.value))}
                    className="mt-2.5 w-full accent-cyan-400"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-mono text-[10px] text-lab-muted">
                    min_samples_split ({minSamplesSplit})
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={30}
                    value={minSamplesSplit}
                    onChange={(e) => setMinSamplesSplit(Number(e.target.value))}
                    className="mt-2.5 w-full accent-cyan-400"
                  />
                </div>
              )}

              <div>
                <label className="block font-mono text-[10px] text-lab-muted">
                  max_depth ({maxDepth})
                </label>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={maxDepth}
                  onChange={(e) => setMaxDepth(Number(e.target.value))}
                  className="mt-2.5 w-full accent-cyan-400"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] text-lab-muted">
                  min_samples_leaf ({minSamplesLeaf})
                </label>
                <input
                  type="range"
                  min={1}
                  max={20}
                  value={minSamplesLeaf}
                  onChange={(e) => setMinSamplesLeaf(Number(e.target.value))}
                  className="mt-2.5 w-full accent-cyan-400"
                />
              </div>
            </>
          )}

          <div className="flex items-end">
            <button
              type="button"
              disabled={compareMutation.isPending || data.saved_runs.length >= 8}
              onClick={() => compareMutation.mutate()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-lab-violet px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              {compareMutation.isPending ? "Running..." : "Train & Compare"}
            </button>
          </div>
        </div>

        {(compareMutation.isError || saveCurrentMutation.isError) && (
          <div className="mt-3">
            <ErrorState
              title="Comparison run failed"
              message={
                ((compareMutation.error ?? saveCurrentMutation.error) as Error)?.message ??
                "Error saving configuration"
              }
            />
          </div>
        )}

        {/* Saved Configurations Table */}
        <div className="mt-4">
          {data.saved_runs.length === 0 ? (
            <EmptyState
              title="No configurations saved for comparison yet"
              description="Click 'Save Active Model' or benchmark Decision Tree, Linear/Ridge, and Random Forest side by side using 'Train & Compare'."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-lab-border">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-lab-border bg-lab-elevated/60 text-[10px] text-lab-muted">
                  <tr>
                    <th className="px-3 py-2">Configuration</th>
                    <th className="px-3 py-2">Algorithm</th>
                    <th className="px-3 py-2 text-right">Structure</th>
                    <th className="px-3 py-2 text-right text-lab-cyan">Train R²</th>
                    <th className="px-3 py-2 text-right text-lab-emerald">Test R²</th>
                    <th className="px-3 py-2 text-right text-lab-cyan">Train RMSE</th>
                    <th className="px-3 py-2 text-right text-lab-violet">Test RMSE</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-lab-border/70 tabular-nums">
                  {data.saved_runs.map((run) => (
                    <tr key={run.run_id} className="hover:bg-lab-elevated/30">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-lab-text">{run.label}</span>
                          {run.is_active && <StatusBadge tone="emerald">ACTIVE</StatusBadge>}
                        </div>
                        <div className="text-[10px] text-lab-dim">
                          {run.algorithm === "linear_regression"
                            ? `alpha=${run.parameters.alpha ?? 0} · intercept=${run.parameters.fit_intercept !== false ? "on" : "off"}`
                            : `${run.parameters.criterion} · split=${run.parameters.min_samples_split} · leaf=${run.parameters.min_samples_leaf}`}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-lab-muted">{run.algorithm_label}</td>
                      <td className="px-3 py-2 text-right text-lab-muted">
                        {run.algorithm === "linear_regression"
                          ? "Linear"
                          : run.algorithm === "random_forest"
                            ? `d̄=${run.tree_depth} · ${run.leaf_count.toLocaleString()} leaves`
                            : `${run.tree_depth} / ${run.node_count} / ${run.leaf_count}`}
                      </td>
                      <td className="px-3 py-2 text-right text-lab-cyan">
                        {run.train_metrics.r2.toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-lab-emerald">
                        {run.test_metrics.r2.toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right text-lab-muted">
                        ${Math.round(run.train_metrics.rmse).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-lab-violet">
                        ${Math.round(run.test_metrics.rmse).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!run.is_active && (
                            <button
                              type="button"
                              disabled={activateMutation.isPending}
                              onClick={() => activateMutation.mutate(run.run_id)}
                              className="rounded-md border border-lab-emerald/40 bg-lab-emerald/10 px-2 py-0.5 text-[10px] text-lab-emerald hover:bg-lab-emerald/20"
                            >
                              Activate
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(run.run_id)}
                            className="rounded-md border border-lab-borderStrong p-1 text-lab-dim hover:border-lab-rose/50 hover:text-lab-rose"
                            title="Remove comparison run"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
