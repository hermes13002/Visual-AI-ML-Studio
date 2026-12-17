import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Cpu,
  GitBranch,
  Layers,
  Maximize2,
  Play,
  Route,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  fetchInferenceSchema,
  runDynamicInferenceApi,
} from "../../../api/evaluationInference";
import type { LiveInferenceResponse } from "../../../types/evaluationInference";
import type { ExperimentSession } from "../../../types/experiment";
import type { TreeNodeData } from "../../../types/modelTraining";
import { EmptyState, ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { DecisionTreeVisualizer } from "../model-training/DecisionTreeVisualizer";

interface LiveInferencePhaseProps {
  session: ExperimentSession;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "8px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

export function LiveInferencePhase({ session }: LiveInferencePhaseProps) {
  const queryClient = useQueryClient();

  const [featureValues, setFeatureValues] = useState<Record<string, string | number | null>>({});
  const [result, setResult] = useState<LiveInferenceResponse | null>(null);
  const [selectedNode, setSelectedNode] = useState<TreeNodeData | null>(null);

  const {
    data: schema,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["inference-schema", session.session_id, session.model_status.algorithm],
    queryFn: () => fetchInferenceSchema(session.session_id),
    enabled: Boolean(session.model_status.trained),
  });

  useEffect(() => {
    if (!schema) return;
    setFeatureValues((prev) => {
      const next: Record<string, string | number | null> = {};
      for (const f of schema.fields) {
        next[f.name] = prev[f.name] !== undefined ? prev[f.name] : f.default;
      }
      return next;
    });
  }, [schema]);

  const predictMutation = useMutation({
    mutationFn: () => runDynamicInferenceApi(session.session_id, featureValues),
    onSuccess: (res) => {
      setResult(res);
      queryClient.setQueryData(["session", session.session_id], res.session);
      const leaf =
        res.final_leaf_node_id !== null
          ? res.tree_nodes.find((n) => n.node_id === res.final_leaf_node_id) ?? null
          : null;
      setSelectedNode(leaf);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    predictMutation.mutate();
  };

  if (!session.model_status.trained) {
    return (
      <ErrorState
        title="No trained model available"
        message="Train a model in Phase 6 before running live inference."
      />
    );
  }

  if (isLoading) {
    return <LoadingState label="Building dynamic inference form from trained feature schema..." />;
  }

  if (isError || !schema) {
    return (
      <ErrorState
        title="Inference schema unavailable"
        message={error instanceof Error ? error.message : "Could not load inference schema."}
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
            <span className="text-lab-cyan">Phase 08</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className="text-lab-emerald">Live inference</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className="text-lab-violet">{schema.algorithm_label}</span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-lab-text">
            Dynamic Live Inference &amp; Explainability
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-lab-muted">
            Controls below are auto-generated from your dataset&apos;s feature schema. Submit any
            values to score them through the fitted pipeline, or open the full-screen studio for
            real-time slider streaming.
          </p>
        </div>

        <Link
          to={`/workspace/${session.session_id}/inference`}
          className="inline-flex items-center gap-2 rounded-xl bg-lab-cyan px-4 py-2 text-xs font-semibold text-lab-bg transition-colors hover:bg-cyan-300"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Open Full-Screen Live Inference Studio
        </Link>
      </div>

      {/* Dynamic Input Form + Prediction Readout */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-lab-border bg-lab-surface p-5 xl:col-span-5"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-lab-cyan" />
              <h3 className="text-xs font-semibold text-lab-text">
                Input features ({schema.fields.length})
              </h3>
            </div>
            <span className="font-mono text-[10px] text-lab-dim">{schema.task_type}</span>
          </div>

          <div className="grid max-h-[380px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
            {schema.fields.map((field) => (
              <div key={field.name}>
                <label className="block truncate font-mono text-[10px] text-lab-muted" title={field.name}>
                  {field.name}
                </label>
                {field.kind === "categorical" ? (
                  <select
                    value={String(featureValues[field.name] ?? field.default ?? "")}
                    onChange={(e) =>
                      setFeatureValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
                  >
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    step={field.step ?? (field.kind === "integer" ? 1 : 0.1)}
                    value={featureValues[field.name] === null ? "" : Number(featureValues[field.name] ?? field.default ?? 0)}
                    onChange={(e) =>
                      setFeatureValues((prev) => ({
                        ...prev,
                        [field.name]: e.target.value === "" ? 0 : Number(e.target.value),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
                  />
                )}
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={predictMutation.isPending}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-lab-cyan px-4 py-2.5 text-xs font-semibold text-lab-bg transition-colors hover:bg-cyan-300 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {predictMutation.isPending
              ? "Running Fitted Pipeline..."
              : schema.task_type === "clustering"
                ? "Assign Cluster Segment"
                : schema.task_type === "classification"
                  ? `Predict ${schema.target_column ?? "Class"}`
                  : `Predict ${schema.target_column ?? "Value"}`}
          </button>

          {predictMutation.isError && (
            <div className="mt-3">
              <ErrorState
                title="Inference failed"
                message={
                  predictMutation.error instanceof Error
                    ? predictMutation.error.message
                    : "Prediction request failed"
                }
              />
            </div>
          )}
        </form>

        {/* Prediction Result & Task-Aware Explainability */}
        <section className="rounded-xl border border-lab-border bg-lab-surface p-5 xl:col-span-7">
          {!result ? (
            <EmptyState
              title="Submit inputs to run live inference"
              description="The active fitted Scikit-learn pipeline will score your observation and return real-time explainability."
            />
          ) : (
            <div className="space-y-4">
              {/* Hero Output */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-lab-emerald/35 bg-lab-emerald/10 p-4">
                <div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-emerald">
                    {result.task_type === "classification"
                      ? `Predicted ${schema.target_column ?? "Class"}`
                      : result.task_type === "clustering"
                        ? "Assigned Cluster Segment"
                        : `Predicted ${schema.target_column ?? "Target"}`}{" "}
                    · {result.algorithm_label}
                  </div>
                  <div className="mt-1 font-mono text-3xl font-bold text-lab-emerald tabular-nums">
                    {result.task_type === "classification"
                      ? result.predicted_label
                      : result.task_type === "clustering"
                        ? result.assigned_cluster === -1
                          ? "Noise (-1)"
                          : `Cluster #${result.assigned_cluster}`
                        : schema.target_column === "price"
                          ? `$${Math.round(result.predicted_price).toLocaleString()}`
                          : result.predicted_price.toLocaleString()}
                  </div>
                </div>

                {result.algorithm === "random_forest" && result.forest_tree_count && (
                  <div className="space-y-1 text-right font-mono text-[11px] tabular-nums">
                    <div>
                      Forest spread:{" "}
                      <strong className="text-lab-cyan">
                        {Math.round(result.forest_prediction_min ?? 0).toLocaleString()} –{" "}
                        {Math.round(result.forest_prediction_max ?? 0).toLocaleString()}
                      </strong>
                    </div>
                    <div className="text-lab-muted">
                      {result.forest_tree_count} trees · Std ±
                      {Math.round(result.forest_prediction_std ?? 0).toLocaleString()}
                    </div>
                  </div>
                )}

                {result.final_leaf_node_id !== null && result.algorithm !== "random_forest" && (
                  <div className="space-y-1 text-right font-mono text-[11px] tabular-nums">
                    <div>
                      Final leaf: <strong className="text-lab-cyan">Node #{result.final_leaf_node_id}</strong>
                    </div>
                    <div className="text-lab-muted">
                      Samples: <strong>{result.leaf_samples}</strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Classification Class Probability Bars */}
              {result.task_type === "classification" && result.class_probabilities.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-lab-text">Class probabilities</h4>
                  <div className="space-y-2">
                    {result.class_probabilities.map((cp) => (
                      <div key={cp.label} className="space-y-1 font-mono text-xs">
                        <div className="flex justify-between tabular-nums">
                          <span className="text-lab-text">{cp.label}</span>
                          <span className="text-lab-cyan">{(cp.probability * 100).toFixed(1)}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-lab-elevated">
                          <div
                            className="h-full rounded-full bg-lab-cyan transition-all"
                            style={{ width: `${Math.max(2, cp.probability * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Clustering Nearest Centroid Distances */}
              {result.task_type === "clustering" && result.centroid_distances.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-lab-cyan" />
                    <h4 className="text-xs font-semibold text-lab-text">
                      Euclidean distance to cluster centroids (scaled feature space)
                    </h4>
                  </div>
                  <div className="space-y-1.5 font-mono text-xs tabular-nums">
                    {result.centroid_distances.map((cd, idx) => (
                      <div
                        key={cd.cluster}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                          idx === 0
                            ? "border-lab-emerald/40 bg-lab-emerald/10 text-lab-emerald"
                            : "border-lab-border bg-lab-bg/70 text-lab-muted"
                        }`}
                      >
                        <span>
                          Cluster #{cd.cluster} {idx === 0 ? "(nearest)" : ""}
                        </span>
                        <span className="font-semibold">d = {cd.distance.toFixed(3)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Derived features computed automatically */}
              {Object.keys(result.derived_features_computed).length > 0 && (
                <div className="rounded-lg border border-lab-border bg-lab-bg/60 p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase text-lab-violet">
                    <Sparkles className="h-3 w-3" />
                    Auto-computed engineered features
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(result.derived_features_computed).map(([k, v]) => (
                      <StatusBadge key={k} tone="violet">
                        {k}: {String(v ?? "NaN")}
                      </StatusBadge>
                    ))}
                  </div>
                </div>
              )}

              {/* Linear / Logistic Additive Breakdown */}
              {result.linear_contributions.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-lab-cyan" />
                    <h4 className="text-xs font-semibold text-lab-text">
                      Additive feature contributions (base {result.linear_intercept?.toLocaleString()})
                    </h4>
                  </div>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={result.linear_contributions.slice(0, 10)}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 12, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
                        <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                        <YAxis type="category" dataKey="feature" width={145} tick={{ fill: "#cbd5e1", fontSize: 10 }} />
                        <ReferenceLine x={0} stroke="#475569" />
                        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                        <Bar dataKey="contribution" radius={[4, 4, 4, 4]}>
                          {result.linear_contributions.slice(0, 10).map((item) => (
                            <Cell key={item.feature} fill={item.contribution >= 0 ? "#22d3ee" : "#fb7185"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Tree Decision Path */}
              {result.steps.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <Route className="h-4 w-4 text-lab-amber" />
                    <h4 className="text-xs font-semibold text-lab-text">
                      Decision path ({result.steps.length} visited nodes)
                    </h4>
                  </div>
                  <ol className="space-y-1.5 font-mono text-[11px]">
                    {result.steps.map((step, idx) => (
                      <li
                        key={step.node_id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 ${
                          step.is_leaf
                            ? "border-lab-emerald/40 bg-lab-emerald/10 text-lab-emerald"
                            : "border-lab-border bg-lab-bg/70 text-lab-text"
                        }`}
                      >
                        <span>
                          <span className="mr-2 text-lab-dim">0{idx + 1}.</span>
                          <span className="mr-2 text-lab-cyan">[#{step.node_id}]</span>
                          {step.rule_text}
                        </span>
                        <span className="shrink-0 text-[10px] text-lab-dim tabular-nums">n={step.samples}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Live Highlighted Decision Tree Visualisation */}
      {result && result.tree_nodes.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-lab-amber" />
              <h3 className="text-xs font-semibold text-lab-text">Live decision tree path highlight</h3>
            </div>
            {selectedNode && (
              <span className="font-mono text-[11px] text-lab-muted">
                Selected: Node #{selectedNode.node_id}
              </span>
            )}
          </div>
          <DecisionTreeVisualizer
            nodes={result.tree_nodes}
            selectedNodeId={selectedNode?.node_id ?? result.final_leaf_node_id}
            highlightedNodeIds={result.node_ids}
            onSelectNode={(n) => setSelectedNode(n)}
            animatePath
          />
        </section>
      )}
    </div>
  );
}
