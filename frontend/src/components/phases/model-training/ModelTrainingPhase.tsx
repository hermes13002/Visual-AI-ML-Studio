import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BarChart3,
  Cpu,
  GitBranch,
  Layers,
  Play,
  Route,
  SearchCode,
  TrendingUp,
} from "lucide-react";
import { fetchAlgorithmRegistry } from "../../../api/experiments";
import {
  fetchDecisionPath,
  fetchForestMemberTree,
  fetchModelState,
  trainDecisionTree,
} from "../../../api/modelTraining";
import type { ExperimentSession } from "../../../types/experiment";
import type { AlgorithmSpec, TreeNodeData } from "../../../types/modelTraining";
import { EmptyState, ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { useChartTheme } from "../../../utils/chartTheme";
import { DecisionTreeVisualizer } from "./DecisionTreeVisualizer";

interface ModelTrainingPhaseProps {
  session: ExperimentSession;
  onNavigateNext?: () => void;
}

const CLUSTER_COLORS = ["#2b6cb0", "#6b5ca5", "#2d7a4a", "#c97a16", "#c44554", "#3b82a6"];

function buildDefaults(spec: AlgorithmSpec): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const hp of spec.hyperparameters) {
    out[hp.name] = hp.default;
  }
  return out;
}

export function ModelTrainingPhase({ session, onNavigateNext }: ModelTrainingPhaseProps) {
  const queryClient = useQueryClient();
  const chartTheme = useChartTheme();

  const [selectedAlgoId, setSelectedAlgoId] = useState<string>("");
  const [paramValues, setParamValues] = useState<Record<string, string | number | boolean | null>>({});
  const [selectedNode, setSelectedNode] = useState<TreeNodeData | null>(null);
  const [selectedObsIndex, setSelectedObsIndex] = useState<number | null>(null);
  const [forestTreeIndex, setForestTreeIndex] = useState(0);

  const { data: algorithms, isLoading: loadingAlgos } = useQuery({
    queryKey: ["algorithms", session.task_type],
    queryFn: () => fetchAlgorithmRegistry(session.task_type),
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["model-state", session.session_id],
    queryFn: () => fetchModelState(session.session_id),
  });

  // Sync default algorithm and hyperparameters from registry or trained session state
  useEffect(() => {
    if (!algorithms || algorithms.length === 0) return;

    if (data?.trained && data.hyperparameters) {
      const matched = algorithms.find((a) => a.id === data.algorithm) ?? algorithms[0];
      setSelectedAlgoId(matched.id);
      const defaults = buildDefaults(matched);
      const merged: Record<string, string | number | boolean | null> = { ...defaults };
      const hp = data.hyperparameters;
      if (hp.max_depth !== undefined && "max_depth" in defaults) merged.max_depth = hp.max_depth;
      if (hp.min_samples_split !== undefined && "min_samples_split" in defaults) merged.min_samples_split = hp.min_samples_split;
      if (hp.min_samples_leaf !== undefined && "min_samples_leaf" in defaults) merged.min_samples_leaf = hp.min_samples_leaf;
      if (hp.criterion !== undefined && "criterion" in defaults) merged.criterion = hp.criterion;
      if (hp.random_state !== undefined && "random_state" in defaults) merged.random_state = hp.random_state;
      if (hp.n_estimators !== undefined && "n_estimators" in defaults) merged.n_estimators = hp.n_estimators;
      if (hp.fit_intercept !== undefined && "fit_intercept" in defaults) merged.fit_intercept = hp.fit_intercept;
      if (hp.alpha !== undefined && "alpha" in defaults) merged.alpha = hp.alpha;
      if (hp.extra_params) {
        Object.assign(merged, hp.extra_params);
      }
      setParamValues(merged);
      setForestTreeIndex(0);
      if (data.nodes.length > 0) {
        setSelectedNode((prev) =>
          prev ? data.nodes.find((n) => n.node_id === prev.node_id) ?? data.nodes[0] : data.nodes[0],
        );
      } else {
        setSelectedNode(null);
      }
    } else if (!selectedAlgoId || !algorithms.some((a) => a.id === selectedAlgoId)) {
      const first = algorithms[0];
      setSelectedAlgoId(first.id);
      setParamValues(buildDefaults(first));
    }
  }, [algorithms, data, selectedAlgoId]);

  const activeSpec = algorithms?.find((a) => a.id === selectedAlgoId) ?? algorithms?.[0];

  const handleSelectAlgorithm = (spec: AlgorithmSpec) => {
    setSelectedAlgoId(spec.id);
    setParamValues(buildDefaults(spec));
  };

  const trainedAlgoId = data?.algorithm ?? "";
  const isForestTrained =
    trainedAlgoId === "random_forest" || trainedAlgoId === "random_forest_classifier";
  const isTreeTrained =
    trainedAlgoId === "decision_tree" ||
    trainedAlgoId === "decision_tree_classifier" ||
    isForestTrained;

  const { data: forestTree } = useQuery({
    queryKey: ["forest-tree", session.session_id, forestTreeIndex, data?.node_count, data?.n_estimators],
    queryFn: () => fetchForestMemberTree(session.session_id, forestTreeIndex),
    enabled: Boolean(data?.trained && isForestTrained && forestTreeIndex > 0),
  });

  const activeTreeNodes =
    isForestTrained && forestTreeIndex > 0 && forestTree ? forestTree.nodes : (data?.nodes ?? []);

  const { data: decisionPath, isFetching: loadingPath } = useQuery({
    queryKey: ["decision-path", session.session_id, selectedObsIndex, data?.node_count, trainedAlgoId],
    queryFn: () => fetchDecisionPath(session.session_id, "test", selectedObsIndex!),
    enabled: Boolean(data?.trained && isTreeTrained && selectedObsIndex !== null && forestTreeIndex === 0),
  });

  const trainMutation = useMutation({
    mutationFn: () => {
      const algo = activeSpec?.id ?? "decision_tree";
      return trainDecisionTree(session.session_id, {
        algorithm: algo,
        max_depth: paramValues.max_depth === null ? null : Number(paramValues.max_depth ?? 4),
        min_samples_split: Number(paramValues.min_samples_split ?? 2),
        min_samples_leaf: Number(paramValues.min_samples_leaf ?? 1),
        criterion: String(paramValues.criterion ?? (session.task_type === "classification" ? "gini" : "squared_error")),
        random_state: Number(paramValues.random_state ?? 42),
        n_estimators: Number(paramValues.n_estimators ?? 50),
        fit_intercept: Boolean(paramValues.fit_intercept ?? true),
        alpha: Number(paramValues.alpha ?? 0),
        extra_params: { ...paramValues },
      });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(["model-state", session.session_id], res);
      queryClient.setQueryData(["session", session.session_id], res.session);
      queryClient.invalidateQueries({ queryKey: ["decision-path", session.session_id] });
      queryClient.invalidateQueries({ queryKey: ["evaluation-overview", session.session_id] });
      setForestTreeIndex(0);
      setSelectedObsIndex(null);
      setSelectedNode(res.nodes[0] ?? null);
    },
  });

  if (isLoading || loadingAlgos) {
    return <LoadingState label="Loading algorithm registry and training workspace..." />;
  }

  if (isError || !data || !activeSpec) {
    return (
      <ErrorState
        title="Unable to load Model Training"
        message={error instanceof Error ? error.message : "Backend request failed"}
        onRetry={() => refetch()}
      />
    );
  }

  const topImportances = data.feature_importances.filter((f) => f.importance > 0).slice(0, 12);
  const topCoefficients = data.coefficients.slice(0, 14);
  const taskLabel =
    session.task_type === "classification"
      ? "Classification"
      : session.task_type === "clustering"
        ? "Clustering"
        : "Regression";

  // Group PCA points by cluster for scatter plot
  const uniqueClusterIds = Array.from(new Set(data.pca_points.map((p) => p.cluster))).sort((a, b) => a - b);

  return (
    <div className="space-y-5">
      {/* Phase Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-lab-border pb-4">
        <div className="max-w-2xl">
          <div className="font-mono text-[11px] text-lab-muted">
            <span className="text-lab-cyan">Phase 06</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className="text-lab-violet">{taskLabel}</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className={data.trained ? "text-lab-emerald" : "text-lab-muted"}>
              {data.trained ? data.algorithm_label : activeSpec.name}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-lab-text">
            Model Training &amp; Internal Structure
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-lab-muted">
            Select any {taskLabel.toLowerCase()} algorithm from the Scikit-learn registry, adjust its
            hyperparameters, and inspect the fitted model&apos;s live structure.
          </p>
        </div>

        {data.trained && onNavigateNext && (
          <button
            type="button"
            onClick={onNavigateNext}
            className="rounded-xl border border-lab-cyan/40 bg-lab-cyan/10 px-4 py-2 text-xs font-semibold text-lab-cyan transition-colors hover:bg-lab-cyan/20"
          >
            Proceed to Evaluation →
          </button>
        )}
      </div>

      {/* Declarative Algorithm Selector + Dynamic Hyperparameter Controls */}
      <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold text-lab-text">
              {taskLabel} algorithms ({algorithms?.length ?? 0})
            </h3>
          </div>
          {activeSpec.requires_scaling && (
            <StatusBadge tone="violet">Auto StandardScaler (train-only)</StatusBadge>
          )}
        </div>

        <div className="mb-5 flex flex-wrap gap-2">
          {algorithms?.map((spec) => {
            const active = spec.id === activeSpec.id;
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => handleSelectAlgorithm(spec)}
                className={`rounded-xl border px-3.5 py-2 text-left transition-colors ${
                  active
                    ? "border-lab-cyan/60 bg-lab-cyan/15 text-lab-cyan"
                    : "border-lab-border bg-lab-bg/60 text-lab-muted hover:border-lab-borderStrong hover:text-lab-text"
                }`}
              >
                <div className="text-xs font-semibold">{spec.name}</div>
                <div className="mt-0.5 text-[10px] text-lab-dim">{spec.description}</div>
              </button>
            );
          })}
        </div>

        {/* Auto-Rendered Hyperparameter Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {activeSpec.hyperparameters.map((hp) => {
            const val = paramValues[hp.name] ?? hp.default;

            if (hp.kind === "select") {
              return (
                <div key={hp.name}>
                  <label className="block font-mono text-[11px] text-lab-muted">{hp.label}</label>
                  <select
                    value={String(val)}
                    onChange={(e) =>
                      setParamValues((prev) => ({ ...prev, [hp.name]: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
                  >
                    {hp.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              );
            }

            if (hp.kind === "bool") {
              return (
                <div key={hp.name}>
                  <label className="block font-mono text-[11px] text-lab-muted">{hp.label}</label>
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 text-xs text-lab-text">
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      onChange={(e) =>
                        setParamValues((prev) => ({ ...prev, [hp.name]: e.target.checked }))
                      }
                      className="accent-cyan-400"
                    />
                    <span>{Boolean(val) ? "Enabled" : "Disabled"}</span>
                  </label>
                </div>
              );
            }

            if (hp.kind === "nullable_int") {
              const isUnlimited = val === null;
              return (
                <div key={hp.name}>
                  <div className="flex items-center justify-between font-mono text-[11px] text-lab-muted">
                    <span>{hp.label}</span>
                    <label className="flex cursor-pointer items-center gap-1 text-[10px]">
                      <input
                        type="checkbox"
                        checked={isUnlimited}
                        onChange={(e) =>
                          setParamValues((prev) => ({
                            ...prev,
                            [hp.name]: e.target.checked ? null : Number(hp.default ?? 4),
                          }))
                        }
                        className="accent-cyan-400"
                      />
                      None
                    </label>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="range"
                      min={hp.min ?? 1}
                      max={hp.max ?? 15}
                      step={hp.step ?? 1}
                      disabled={isUnlimited}
                      value={isUnlimited ? Number(hp.default ?? 4) : Number(val)}
                      onChange={(e) =>
                        setParamValues((prev) => ({ ...prev, [hp.name]: Number(e.target.value) }))
                      }
                      className="w-full accent-cyan-400 disabled:opacity-35"
                    />
                    <span className="w-7 text-right font-mono text-xs text-lab-cyan tabular-nums">
                      {isUnlimited ? "∞" : String(val)}
                    </span>
                  </div>
                </div>
              );
            }

            if (hp.name === "random_state") {
              return (
                <div key={hp.name}>
                  <label className="block font-mono text-[11px] text-lab-muted">{hp.label}</label>
                  <input
                    type="number"
                    min={0}
                    max={999999}
                    value={Number(val)}
                    onChange={(e) =>
                      setParamValues((prev) => ({
                        ...prev,
                        [hp.name]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
                  />
                </div>
              );
            }

            return (
              <div key={hp.name}>
                <div className="flex items-center justify-between font-mono text-[11px] text-lab-muted">
                  <span>{hp.label}</span>
                  <span className="text-lab-cyan tabular-nums">{String(val)}</span>
                </div>
                <input
                  type="range"
                  min={hp.min ?? 0}
                  max={hp.max ?? 100}
                  step={hp.step ?? 1}
                  value={Number(val)}
                  onChange={(e) =>
                    setParamValues((prev) => ({ ...prev, [hp.name]: Number(e.target.value) }))
                  }
                  className="mt-2.5 w-full accent-cyan-400"
                />
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-lab-border pt-3">
          <p className="text-[11px] text-lab-muted">
            Pipeline:{" "}
            <code className="text-lab-cyan">
              ColumnTransformer({activeSpec.requires_scaling ? "impute + scale + OHE" : "impute + OHE"})
            </code>{" "}
            → <code className="text-lab-violet">{activeSpec.name}</code>
          </p>
          <button
            type="button"
            disabled={trainMutation.isPending}
            onClick={() => trainMutation.mutate()}
            className="lab-brutal-btn inline-flex items-center gap-2 rounded-lg bg-lab-emerald/25 px-4 py-2 text-xs font-semibold text-lab-emerald disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {trainMutation.isPending ? "Fitting Model..." : `Fit ${activeSpec.name}`}
          </button>
        </div>

        {trainMutation.isError && (
          <div className="mt-3">
            <ErrorState
              title="Training failed"
              message={
                trainMutation.error instanceof Error ? trainMutation.error.message : "Model fit error"
              }
            />
          </div>
        )}
      </section>

      {/* Trained Results */}
      {!data.trained ? (
        <EmptyState
          title="No model trained yet"
          description="Choose an algorithm above and click Fit to train a real Scikit-learn pipeline on your prepared dataset."
        />
      ) : (
        <>
          {/* Telemetry Strip */}
          <div className="grid grid-cols-2 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface sm:grid-cols-4 lg:divide-x lg:divide-y-0">
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">Active estimator</div>
              <div className="mt-1 truncate font-mono text-sm font-semibold text-lab-cyan">
                {data.algorithm_label}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">Fit duration / rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-lab-text tabular-nums">
                {data.training_duration_ms?.toFixed(1)} ms · {data.training_samples} rows
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">{data.primary_metric_name}</div>
              <div className="mt-1 font-mono text-base font-semibold text-lab-emerald tabular-nums">
                {data.primary_metric_value !== null
                  ? data.task_type === "classification"
                    ? `${(data.primary_metric_value * 100).toFixed(1)}%`
                    : data.primary_metric_value.toFixed(4)
                  : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">
                {data.task_type === "clustering"
                  ? "Clusters / Davies-Bouldin"
                  : data.task_type === "classification"
                    ? "Classes / Train Acc"
                    : "Test RMSE"}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold text-lab-violet tabular-nums">
                {data.task_type === "clustering"
                  ? `${data.cluster_count ?? 0} clusters · DB ${data.davies_bouldin_score?.toFixed(2) ?? "—"}`
                  : data.task_type === "classification"
                    ? `${data.class_labels.length} classes · ${((data.train_primary_metric ?? 0) * 100).toFixed(1)}%`
                    : `${Math.round(data.test_rmse ?? 0).toLocaleString()}`}
              </div>
            </div>
          </div>

          {/* CLUSTERING: 2D PCA Cluster Map + Centroid Profile Table */}
          {data.task_type === "clustering" && data.pca_points.length > 0 && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <section className="rounded-xl border border-lab-border bg-lab-surface p-5 xl:col-span-7">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-lab-cyan" />
                    <h3 className="text-xs font-semibold text-lab-text">
                      2D PCA cluster projection
                    </h3>
                  </div>
                  {data.pca_variance_explained.length >= 2 && (
                    <span className="font-mono text-[10px] text-lab-dim">
                      PC1 {(data.pca_variance_explained[0] * 100).toFixed(1)}% · PC2{" "}
                      {(data.pca_variance_explained[1] * 100).toFixed(1)}% variance
                    </span>
                  )}
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 8, right: 16, bottom: 12, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                      <XAxis type="number" dataKey="x" name="PC1" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                      <YAxis type="number" dataKey="y" name="PC2" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                      <Tooltip contentStyle={chartTheme.tooltipStyle} />
                      {uniqueClusterIds.map((cid, idx) => (
                        <Scatter
                          key={cid}
                          name={cid === -1 ? "Noise (-1)" : `Cluster ${cid}`}
                          data={data.pca_points.filter((p) => p.cluster === cid)}
                          fill={cid === -1 ? "#64748b" : chartTheme.clusterColors[idx % chartTheme.clusterColors.length]}
                          fillOpacity={0.85}
                        />
                      ))}
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-xl border border-lab-border bg-lab-surface p-5 xl:col-span-5">
                <h3 className="mb-3 text-xs font-semibold text-lab-text">
                  Cluster segment profiles (feature means)
                </h3>
                <div className="space-y-2.5 overflow-y-auto max-h-72">
                  {data.cluster_profiles.map((prof, idx) => (
                    <div
                      key={prof.cluster}
                      className="rounded-lg border border-lab-border bg-lab-bg/70 p-3 font-mono text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="font-semibold"
                          style={{
                            color:
                              prof.cluster === -1
                                ? "#94a3b8"
                                : CLUSTER_COLORS[idx % CLUSTER_COLORS.length],
                          }}
                        >
                          {prof.cluster === -1 ? "Noise (-1)" : `Cluster #${prof.cluster}`}
                        </span>
                        <span className="text-lab-muted tabular-nums">
                          {prof.count} rows ({prof.pct}%)
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-lab-dim tabular-nums">
                        {Object.entries(prof.feature_means).map(([k, v]) => (
                          <span key={k}>
                            {k}: <strong className="text-lab-text">{v}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* LINEAR / LOGISTIC: Signed Coefficients */}
          {topCoefficients.length > 0 && (
            <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-lab-cyan" />
                  <h3 className="text-xs font-semibold text-lab-text">
                    {data.task_type === "classification"
                      ? "Learned log-odds coefficients (positive increases class probability)"
                      : "Learned feature coefficients (impact per unit)"}
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-lab-muted tabular-nums">
                  Intercept: {data.intercept?.toLocaleString() ?? "0"}
                </span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topCoefficients}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} horizontal={false} />
                    <XAxis type="number" tick={{ fill: chartTheme.axisTick, fontSize: 10, fontFamily: "JetBrains Mono" }} />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={165}
                      tick={{ fill: chartTheme.axisLabel, fontSize: 10, fontFamily: "JetBrains Mono" }}
                    />
                    <ReferenceLine x={0} stroke={chartTheme.refLineStroke} />
                    <Tooltip contentStyle={chartTheme.tooltipStyle} cursor={chartTheme.barCursor} />
                    <Bar dataKey="coefficient" radius={[4, 4, 4, 4]}>
                      {topCoefficients.map((item) => (
                        <Cell
                          key={item.feature}
                          fill={item.coefficient >= 0 ? chartTheme.primary : chartTheme.rose}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* TREE / RANDOM FOREST: Interactive D3 Tree Visualiser + Forest Picker */}
          {isTreeTrained && activeTreeNodes.length > 0 && (
            <>
              <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Route className="h-4 w-4 text-lab-amber" />
                    <h3 className="text-xs font-semibold text-lab-text">
                      {isForestTrained
                        ? "Forest tree inspector & observation path (Tree #1)"
                        : "Highlight real observation decision path"}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isForestTrained && (data.n_estimators ?? 0) > 1 && (
                      <select
                        value={forestTreeIndex}
                        onChange={(e) => {
                          const nextIdx = Number(e.target.value);
                          setForestTreeIndex(nextIdx);
                          if (nextIdx > 0) setSelectedObsIndex(null);
                        }}
                        className="rounded-lg border border-lab-violet/40 bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-violet"
                      >
                        {Array.from({ length: data.n_estimators ?? 1 }, (_, i) => (
                          <option key={i} value={i}>
                            Member Tree #{i + 1} of {data.n_estimators}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      value={selectedObsIndex === null ? "" : String(selectedObsIndex)}
                      disabled={isForestTrained && forestTreeIndex > 0}
                      onChange={(e) =>
                        setSelectedObsIndex(e.target.value === "" ? null : Number(e.target.value))
                      }
                      className="max-w-md rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text disabled:opacity-45"
                    >
                      <option value="">No path highlighted (view full tree)</option>
                      {data.sample_observations.map((obs) => (
                        <option key={obs.row_index} value={obs.row_index}>
                          {obs.summary_label}
                        </option>
                      ))}
                    </select>
                    {loadingPath && <span className="font-mono text-[10px] text-lab-amber">Tracing...</span>}
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="xl:col-span-9">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-lab-cyan" />
                      <h3 className="text-xs font-semibold text-lab-text">
                        {isForestTrained
                          ? `Random Forest member tree #${forestTreeIndex + 1} topology`
                          : "Extracted decision tree topology (zoom, pan & click nodes)"}
                      </h3>
                    </div>
                    <span className="font-mono text-[10px] text-lab-dim">
                      {activeTreeNodes.length} nodes extracted from sklearn
                    </span>
                  </div>

                  <DecisionTreeVisualizer
                    nodes={activeTreeNodes}
                    selectedNodeId={selectedNode?.node_id ?? null}
                    highlightedNodeIds={forestTreeIndex === 0 ? (decisionPath?.node_ids ?? []) : []}
                    onSelectNode={(node) => setSelectedNode(node)}
                  />
                </div>

                <aside className="rounded-xl border border-lab-border bg-lab-surface p-4 xl:col-span-3">
                  <div className="flex items-center gap-2 border-b border-lab-border pb-2.5">
                    <SearchCode className="h-4 w-4 text-lab-violet" />
                    <h3 className="text-xs font-semibold text-lab-text">Node inspector</h3>
                  </div>

                  {selectedNode ? (
                    <div className="mt-3 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-semibold text-lab-text">
                          Node #{selectedNode.node_id}
                        </span>
                        <StatusBadge tone={selectedNode.is_leaf ? "emerald" : "cyan"}>
                          {selectedNode.is_leaf ? "LEAF" : "SPLIT"} · D{selectedNode.depth}
                        </StatusBadge>
                      </div>

                      {selectedNode.is_leaf ? (
                        <div className="rounded-lg border border-lab-emerald/30 bg-lab-emerald/10 p-3">
                          <div className="font-mono text-[10px] uppercase text-lab-emerald">
                            Leaf output
                          </div>
                          <div className="mt-1 font-mono text-lg font-semibold text-lab-emerald tabular-nums">
                            {selectedNode.predicted_label
                              ? `${selectedNode.predicted_label} (${selectedNode.predicted_value}%)`
                              : selectedNode.predicted_value.toLocaleString()}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-lab-cyan/30 bg-lab-cyan/10 p-3">
                          <div className="font-mono text-[10px] uppercase text-lab-cyan">
                            Split rule
                          </div>
                          <div className="mt-1 font-mono text-xs font-semibold text-lab-text">
                            {selectedNode.split_rule}
                          </div>
                        </div>
                      )}

                      <dl className="space-y-2 font-mono text-[11px] tabular-nums">
                        <div className="flex justify-between border-b border-lab-border/60 pb-1.5">
                          <dt className="text-lab-dim">Samples</dt>
                          <dd className="text-lab-text">{selectedNode.samples}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-lab-dim">Impurity / loss</dt>
                          <dd className="text-lab-amber">{selectedNode.impurity.toLocaleString()}</dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-lab-muted">
                      Click any node in the tree to inspect its rule and sample count.
                    </p>
                  )}
                </aside>
              </div>
            </>
          )}

          {/* Feature Importance Chart (when available) */}
          {topImportances.length > 0 && (
            <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-lab-violet" />
                  <h3 className="text-xs font-semibold text-lab-text">Feature importance</h3>
                </div>
                <span className="font-mono text-[10px] text-lab-dim">Sum = 1.00</span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topImportances}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fill: chartTheme.axisTick, fontSize: 10, fontFamily: "JetBrains Mono" }}
                    />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={165}
                      tick={{ fill: chartTheme.axisLabel, fontSize: 10, fontFamily: "JetBrains Mono" }}
                    />
                    <Tooltip
                      contentStyle={chartTheme.tooltipStyle}
                      cursor={chartTheme.barCursor}
                      formatter={(value: number) => [`${(value * 100).toFixed(2)}%`, "Importance"]}
                    />
                    <Bar dataKey="importance" fill={chartTheme.secondary} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
