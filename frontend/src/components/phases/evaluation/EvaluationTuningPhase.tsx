import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
import { fetchAlgorithmRegistry } from "../../../api/experiments";
import {
  activateSavedRun,
  compareHyperparameterConfig,
  completeEvaluationPhase,
  deleteSavedRun,
  fetchEvaluationOverview,
  saveCurrentComparisonRun,
} from "../../../api/evaluationInference";
import type { ExperimentSession } from "../../../types/experiment";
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
const CLUSTER_COLORS = ["#22d3ee", "#818cf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa"];

export function EvaluationTuningPhase({
  session,
  onNavigateToInference,
}: EvaluationTuningPhaseProps) {
  const queryClient = useQueryClient();

  const [compareAlgo, setCompareAlgo] = useState<string>("");
  const [label, setLabel] = useState("");
  const [paramA, setParamA] = useState<number>(6);

  const { data: algorithms } = useQuery({
    queryKey: ["algorithms", session.task_type],
    queryFn: () => fetchAlgorithmRegistry(session.task_type),
  });

  useEffect(() => {
    if (algorithms && algorithms.length > 0 && !algorithms.some((a) => a.id === compareAlgo)) {
      const next = algorithms[1] ?? algorithms[0];
      setCompareAlgo(next.id);
    }
  }, [algorithms, compareAlgo]);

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
    mutationFn: () => {
      const extra: Record<string, string | number | boolean | null> = {};
      if (compareAlgo === "kmeans" || compareAlgo === "agglomerative") {
        extra.n_clusters = Math.max(2, Math.min(10, Math.round(paramA)));
      } else if (compareAlgo === "dbscan") {
        extra.eps = Math.max(0.2, Number((paramA / 4).toFixed(2)));
      } else if (compareAlgo === "knn_regressor" || compareAlgo === "knn_classifier") {
        extra.n_neighbors = Math.max(1, Math.min(35, Math.round(paramA)));
      } else if (compareAlgo === "logistic_regression") {
        extra.C = Math.max(0.1, Number(paramA));
      }

      return compareHyperparameterConfig(session.session_id, {
        label: label.trim() || null,
        parameters: {
          algorithm: compareAlgo || algorithms?.[0]?.id || "decision_tree",
          max_depth: Math.max(1, Math.min(15, Math.round(paramA))),
          min_samples_split: 2,
          min_samples_leaf: 1,
          criterion: session.task_type === "classification" ? "gini" : "squared_error",
          random_state: 42,
          n_estimators: 50,
          fit_intercept: true,
          alpha: compareAlgo === "linear_regression" ? paramA : 0,
          extra_params: extra,
        },
        activate: false,
      });
    },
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
    return <LoadingState label="Computing task-specific evaluation diagnostics..." />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Model evaluation unavailable"
        message={error instanceof Error ? error.message : "Train a model in Phase 6 before evaluating."}
        onRetry={() => refetch()}
      />
    );
  }

  const topImportances = data.feature_importances.filter((f) => f.importance > 0).slice(0, 10);
  const uniqueClusterIds = Array.from(new Set(data.pca_points.map((p) => p.cluster))).sort((a, b) => a - b);

  const primaryParamLabel =
    compareAlgo === "linear_regression"
      ? `alpha (${paramA})`
      : compareAlgo === "logistic_regression"
        ? `C (${paramA})`
        : compareAlgo === "kmeans" || compareAlgo === "agglomerative"
          ? `n_clusters (${Math.max(2, Math.min(10, Math.round(paramA)))})`
          : compareAlgo === "dbscan"
            ? `eps (${(paramA / 4).toFixed(2)})`
            : compareAlgo.startsWith("knn")
              ? `n_neighbors (${Math.round(paramA)})`
              : `max_depth (${Math.round(paramA)})`;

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
            <span className="text-lab-violet">{data.algorithm_label}</span>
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
            {completeMutation.isPending ? "Saving..." : isCompleted ? "Completed" : "Complete Phase 7"}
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

      {/* =================================================================== */}
      {/* CLASSIFICATION EVALUATION                                           */}
      {/* =================================================================== */}
      {data.task_type === "classification" && data.classification_test_metrics && (
        <>
          <div className="grid grid-cols-2 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface sm:grid-cols-5 lg:divide-x lg:divide-y-0">
            {[
              { name: "Test Accuracy", val: `${(data.classification_test_metrics.accuracy * 100).toFixed(1)}%`, sub: `Train ${((data.classification_train_metrics?.accuracy ?? 0) * 100).toFixed(1)}%`, accent: "text-lab-emerald" },
              { name: "F1 Score", val: data.classification_test_metrics.f1.toFixed(3), sub: `Train ${data.classification_train_metrics?.f1.toFixed(3) ?? "—"}`, accent: "text-lab-cyan" },
              { name: "Precision", val: data.classification_test_metrics.precision.toFixed(3), sub: "Positive predictive", accent: "text-lab-violet" },
              { name: "Recall", val: data.classification_test_metrics.recall.toFixed(3), sub: "Sensitivity", accent: "text-lab-amber" },
              { name: "ROC-AUC", val: data.classification_test_metrics.roc_auc?.toFixed(3) ?? "N/A", sub: "Binary separability", accent: "text-lab-cyan" },
            ].map((m) => (
              <div key={m.name} className="px-4 py-3.5">
                <div className="text-[11px] text-lab-dim">{m.name}</div>
                <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${m.accent}`}>{m.val}</div>
                <div className="mt-0.5 font-mono text-[10px] text-lab-muted">{m.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Confusion Matrix Heatmap */}
            {data.confusion_matrix && (
              <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
                <h3 className="mb-3 text-xs font-semibold text-lab-text">
                  Confusion matrix (actual rows × predicted columns)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-mono text-xs tabular-nums">
                    <thead>
                      <tr>
                        <th className="p-2 text-left text-[10px] text-lab-dim">Actual \ Pred</th>
                        {data.confusion_matrix.labels.map((lbl) => (
                          <th key={lbl} className="p-2 text-center text-lab-cyan">
                            {lbl}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.confusion_matrix.matrix.map((row, rIdx) => {
                        const rowSum = row.reduce((a, b) => a + b, 0) || 1;
                        return (
                          <tr key={data.confusion_matrix!.labels[rIdx]}>
                            <td className="p-2 font-semibold text-lab-text">
                              {data.confusion_matrix!.labels[rIdx]}
                            </td>
                            {row.map((val, cIdx) => {
                              const isDiag = rIdx === cIdx;
                              const intensity = Math.min(0.85, 0.12 + (val / rowSum) * 0.7);
                              return (
                                <td
                                  key={cIdx}
                                  className="rounded-md border border-lab-border p-3 text-center font-semibold"
                                  style={{
                                    backgroundColor: isDiag
                                      ? `rgba(52, 211, 153, ${intensity})`
                                      : `rgba(251, 113, 133, ${intensity * 0.75})`,
                                  }}
                                >
                                  <div>{val}</div>
                                  <div className="text-[10px] font-normal text-lab-text/80">
                                    {((val / rowSum) * 100).toFixed(0)}%
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* ROC Curve */}
            <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-lab-text">ROC curve (test set)</h3>
                <span className="font-mono text-[10px] text-lab-cyan">
                  AUC = {data.classification_test_metrics.roc_auc?.toFixed(3) ?? "Multiclass"}
                </span>
              </div>
              {data.roc_curve.length > 0 ? (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.roc_curve} margin={{ top: 8, right: 16, bottom: 12, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                      <XAxis dataKey="fpr" type="number" domain={[0, 1]} tick={{ fill: "#94a3b8", fontSize: 10 }} />
                      <YAxis dataKey="tpr" type="number" domain={[0, 1]} tick={{ fill: "#94a3b8", fontSize: 10 }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Line type="monotone" dataKey="tpr" stroke="#22d3ee" strokeWidth={2.2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  title="ROC curve applies to binary classifiers with probability output"
                  description="Inspect the Confusion Matrix and F1/Accuracy metrics on the left."
                />
              )}
            </section>
          </div>
        </>
      )}

      {/* =================================================================== */}
      {/* CLUSTERING EVALUATION                                               */}
      {/* =================================================================== */}
      {data.task_type === "clustering" && data.clustering_metrics && (
        <>
          <div className="grid grid-cols-2 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface sm:grid-cols-4 lg:divide-x lg:divide-y-0">
            {[
              { name: "Silhouette score", val: data.clustering_metrics.silhouette?.toFixed(4) ?? "N/A", sub: "Higher is better (-1 to +1)", accent: "text-lab-emerald" },
              { name: "Davies-Bouldin", val: data.clustering_metrics.davies_bouldin?.toFixed(4) ?? "N/A", sub: "Lower is better", accent: "text-lab-cyan" },
              { name: "Clusters found", val: String(data.clustering_metrics.n_clusters), sub: `Noise points: ${data.clustering_metrics.noise_count}`, accent: "text-lab-violet" },
              { name: "Inertia (SSE)", val: data.clustering_metrics.inertia !== null ? Math.round(data.clustering_metrics.inertia).toLocaleString() : "N/A", sub: "K-Means compactness", accent: "text-lab-amber" },
            ].map((m) => (
              <div key={m.name} className="px-4 py-3.5">
                <div className="text-[11px] text-lab-dim">{m.name}</div>
                <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${m.accent}`}>{m.val}</div>
                <div className="mt-0.5 font-mono text-[10px] text-lab-muted">{m.sub}</div>
              </div>
            ))}
          </div>

          {data.pca_points.length > 0 && (
            <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
              <h3 className="mb-3 text-xs font-semibold text-lab-text">2D PCA cluster separation map</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 16, bottom: 12, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                    <XAxis type="number" dataKey="x" name="PC1" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis type="number" dataKey="y" name="PC2" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    {uniqueClusterIds.map((cid, idx) => (
                      <Scatter
                        key={cid}
                        name={cid === -1 ? "Noise (-1)" : `Cluster ${cid}`}
                        data={data.pca_points.filter((p) => p.cluster === cid)}
                        fill={cid === -1 ? "#64748b" : CLUSTER_COLORS[idx % CLUSTER_COLORS.length]}
                        fillOpacity={0.8}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* REGRESSION EVALUATION                                               */}
      {/* =================================================================== */}
      {data.task_type === "regression" && (
        <>
          <div className="grid grid-cols-1 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {[
              { name: "R² score", train: data.train_metrics.r2.toFixed(4), test: data.test_metrics.r2.toFixed(4), accent: "text-lab-emerald" },
              { name: "RMSE", train: Math.round(data.train_metrics.rmse).toLocaleString(), test: Math.round(data.test_metrics.rmse).toLocaleString(), accent: "text-lab-cyan" },
              { name: "MAE", train: Math.round(data.train_metrics.mae).toLocaleString(), test: Math.round(data.test_metrics.mae).toLocaleString(), accent: "text-lab-violet" },
              { name: "MSE", train: data.train_metrics.mse.toExponential(2), test: data.test_metrics.mse.toExponential(2), accent: "text-lab-amber" },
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

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-lab-text">Actual vs. predicted (test set)</h3>
                <span className="font-mono text-[10px] text-lab-dim">
                  n = {data.actual_vs_predicted.length} rows
                </span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 16, bottom: 12, left: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                    <XAxis type="number" dataKey="actual" name="Actual" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis type="number" dataKey="predicted" name="Predicted" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Scatter data={data.actual_vs_predicted} fill="#22d3ee" fillOpacity={0.7} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-lab-text">Residual distribution (actual − predicted)</h3>
                <span className="font-mono text-[10px] text-lab-dim">Centered near 0 is ideal</span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.residual_histogram} margin={{ top: 8, right: 8, left: -12, bottom: 26 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                    <XAxis dataKey="bin_label" angle={-26} textAnchor="end" height={48} interval={0} tick={{ fill: "#94a3b8", fontSize: 9 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                    <Bar dataKey="count" fill="#818cf8" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <section className="rounded-xl border border-lab-border bg-lab-surface p-4 xl:col-span-5">
              <h3 className="mb-3 text-xs font-semibold text-lab-text">Prediction errors vs. predicted</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 14, bottom: 10, left: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                    <XAxis type="number" dataKey="predicted" name="Predicted" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis type="number" dataKey="residual" name="Residual" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <ReferenceLine y={0} stroke="#34d399" strokeDasharray="4 4" />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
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
                  <BarChart
                    data={[
                      { metric: "MAE", Train: data.train_metrics.mae, Test: data.test_metrics.mae },
                      { metric: "RMSE", Train: data.train_metrics.rmse, Test: data.test_metrics.rmse },
                    ]}
                    margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                    <XAxis dataKey="metric" tick={{ fill: "#cbd5e1", fontSize: 10 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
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
                  <BarChart data={topImportances} layout="vertical" margin={{ top: 4, right: 12, left: 6, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`} tick={{ fill: "#94a3b8", fontSize: 9 }} />
                    <YAxis type="category" dataKey="feature" width={118} tick={{ fill: "#cbd5e1", fontSize: 9 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                    <Bar dataKey="importance" fill="#818cf8" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </>
      )}

      {/* =================================================================== */}
      {/* CROSS-ALGORITHM COMPARISON LAB (Works for ALL 3 Task Modes)         */}
      {/* =================================================================== */}
      <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold text-lab-text">
              Cross-algorithm comparison lab ({data.saved_runs.length}/8 saved)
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

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block font-mono text-[10px] text-lab-muted">Algorithm</label>
            <select
              value={compareAlgo}
              onChange={(e) => setCompareAlgo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
            >
              {algorithms?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-mono text-[10px] text-lab-muted">Label (optional)</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Benchmark run"
              className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 text-xs text-lab-text placeholder:text-lab-dim"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] text-lab-muted">{primaryParamLabel}</label>
            <input
              type="range"
              min={1}
              max={15}
              step={1}
              value={paramA}
              onChange={(e) => setParamA(Number(e.target.value))}
              className="mt-2.5 w-full accent-cyan-400"
            />
          </div>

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

        <div className="mt-4">
          {data.saved_runs.length === 0 ? (
            <EmptyState
              title="No models saved for comparison yet"
              description="Click 'Save Active Model' or benchmark any other algorithm from the registry side by side."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-lab-border">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-lab-border bg-lab-elevated/60 text-[10px] text-lab-muted">
                  <tr>
                    <th className="px-3 py-2">Configuration</th>
                    <th className="px-3 py-2">Algorithm</th>
                    <th className="px-3 py-2 text-right text-lab-cyan">Train Score</th>
                    <th className="px-3 py-2 text-right text-lab-emerald">
                      {data.saved_runs[0]?.primary_metric_name ?? "Test Score"}
                    </th>
                    <th className="px-3 py-2 text-right">Fit Time</th>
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
                      </td>
                      <td className="px-3 py-2 text-lab-muted">{run.algorithm_label}</td>
                      <td className="px-3 py-2 text-right text-lab-cyan">
                        {run.task_type === "classification"
                          ? `${(run.train_primary_metric * 100).toFixed(1)}%`
                          : run.train_primary_metric.toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-lab-emerald">
                        {run.task_type === "classification"
                          ? `${(run.test_primary_metric * 100).toFixed(1)}%`
                          : run.test_primary_metric.toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right text-lab-muted">
                        {run.training_duration_ms.toFixed(1)} ms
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
