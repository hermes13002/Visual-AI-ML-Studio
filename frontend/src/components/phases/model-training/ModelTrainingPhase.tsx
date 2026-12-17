import { useEffect, useState } from "react";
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
  BarChart3,
  Cpu,
  GitBranch,
  Play,
  Route,
  SearchCode,
  TrendingUp,
} from "lucide-react";
import {
  fetchDecisionPath,
  fetchForestMemberTree,
  fetchModelState,
  trainDecisionTree,
} from "../../../api/modelTraining";
import type { ExperimentSession } from "../../../types/experiment";
import type {
  AlgorithmType,
  TreeCriterion,
  TreeNodeData,
} from "../../../types/modelTraining";
import { EmptyState, ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { DecisionTreeVisualizer } from "./DecisionTreeVisualizer";

interface ModelTrainingPhaseProps {
  session: ExperimentSession;
  onNavigateNext?: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "8px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

const ALGORITHM_OPTIONS: {
  id: AlgorithmType;
  label: string;
  subtitle: string;
}[] = [
  {
    id: "decision_tree",
    label: "Decision Tree",
    subtitle: "Interpretable single tree",
  },
  {
    id: "linear_regression",
    label: "Linear / Ridge",
    subtitle: "Additive linear model",
  },
  {
    id: "random_forest",
    label: "Random Forest",
    subtitle: "Bagged tree ensemble",
  },
];

export function ModelTrainingPhase({ session, onNavigateNext }: ModelTrainingPhaseProps) {
  const queryClient = useQueryClient();

  const [algorithm, setAlgorithm] = useState<AlgorithmType>("decision_tree");
  const [useMaxDepth, setUseMaxDepth] = useState(true);
  const [maxDepth, setMaxDepth] = useState(4);
  const [minSamplesSplit, setMinSamplesSplit] = useState(2);
  const [minSamplesLeaf, setMinSamplesLeaf] = useState(1);
  const [criterion, setCriterion] = useState<TreeCriterion>("squared_error");
  const [randomState, setRandomState] = useState(42);
  const [nEstimators, setNEstimators] = useState(50);
  const [fitIntercept, setFitIntercept] = useState(true);
  const [alpha, setAlpha] = useState(0);

  const [selectedNode, setSelectedNode] = useState<TreeNodeData | null>(null);
  const [selectedObsIndex, setSelectedObsIndex] = useState<number | null>(null);
  const [forestTreeIndex, setForestTreeIndex] = useState(0);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["model-state", session.session_id],
    queryFn: () => fetchModelState(session.session_id),
  });

  useEffect(() => {
    if (data?.trained && data.hyperparameters) {
      setAlgorithm(data.algorithm ?? data.hyperparameters.algorithm ?? "decision_tree");
      setUseMaxDepth(data.hyperparameters.max_depth !== null);
      if (data.hyperparameters.max_depth !== null) {
        setMaxDepth(data.hyperparameters.max_depth);
      }
      setMinSamplesSplit(data.hyperparameters.min_samples_split);
      setMinSamplesLeaf(data.hyperparameters.min_samples_leaf);
      setCriterion(data.hyperparameters.criterion);
      setRandomState(data.hyperparameters.random_state);
      if (data.hyperparameters.n_estimators !== undefined) {
        setNEstimators(data.hyperparameters.n_estimators);
      }
      if (data.hyperparameters.fit_intercept !== undefined) {
        setFitIntercept(data.hyperparameters.fit_intercept);
      }
      if (data.hyperparameters.alpha !== undefined) {
        setAlpha(data.hyperparameters.alpha);
      }
      setForestTreeIndex(0);
      if (data.nodes.length > 0) {
        setSelectedNode((prev) =>
          prev ? data.nodes.find((n) => n.node_id === prev.node_id) ?? data.nodes[0] : data.nodes[0],
        );
      } else {
        setSelectedNode(null);
      }
    }
  }, [data]);

  const trainedAlgorithm: AlgorithmType = data?.algorithm ?? "decision_tree";
  const isTreeBasedTrained =
    Boolean(data?.trained) &&
    (trainedAlgorithm === "decision_tree" || trainedAlgorithm === "random_forest");

  const { data: forestTree } = useQuery({
    queryKey: [
      "forest-tree",
      session.session_id,
      forestTreeIndex,
      data?.node_count,
      data?.n_estimators,
    ],
    queryFn: () => fetchForestMemberTree(session.session_id, forestTreeIndex),
    enabled: Boolean(data?.trained && trainedAlgorithm === "random_forest" && forestTreeIndex > 0),
  });

  const activeTreeNodes =
    trainedAlgorithm === "random_forest" && forestTreeIndex > 0 && forestTree
      ? forestTree.nodes
      : (data?.nodes ?? []);

  const { data: decisionPath, isFetching: loadingPath } = useQuery({
    queryKey: [
      "decision-path",
      session.session_id,
      selectedObsIndex,
      data?.node_count,
      data?.tree_depth,
      trainedAlgorithm,
    ],
    queryFn: () => fetchDecisionPath(session.session_id, "test", selectedObsIndex!),
    enabled: Boolean(isTreeBasedTrained && selectedObsIndex !== null && forestTreeIndex === 0),
  });

  const trainMutation = useMutation({
    mutationFn: () =>
      trainDecisionTree(session.session_id, {
        algorithm,
        max_depth: useMaxDepth ? maxDepth : null,
        min_samples_split: minSamplesSplit,
        min_samples_leaf: minSamplesLeaf,
        criterion,
        random_state: randomState,
        n_estimators: nEstimators,
        fit_intercept: fitIntercept,
        alpha,
      }),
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

  if (isLoading) {
    return <LoadingState label="Loading model training workspace..." />;
  }

  if (isError || !data) {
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
  const selectedAlgoLabel =
    algorithm === "linear_regression"
      ? alpha > 0
        ? `Ridge (α=${alpha})`
        : "LinearRegression"
      : algorithm === "random_forest"
        ? `RandomForestRegressor (${nEstimators} trees)`
        : "DecisionTreeRegressor";

  return (
    <div className="space-y-5">
      {/* Phase Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-lab-border pb-4">
        <div className="max-w-2xl">
          <div className="font-mono text-[11px] text-lab-muted">
            <span className="text-lab-cyan">Phase 06</span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className={data.trained ? "text-lab-emerald" : "text-lab-muted"}>
              {data.trained ? "Model fitted" : "Ready to train"}
            </span>
            <span className="mx-2 text-lab-borderStrong">/</span>
            <span className="text-lab-violet">
              {data.trained ? data.algorithm_label : selectedAlgoLabel}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-lab-text">
            Model Training &amp; Internal Structure
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-lab-muted">
            Choose an algorithm, tune its hyperparameters, and fit a real Scikit-learn pipeline on
            your prepared training split. Inspect extracted decision trees, linear feature
            coefficients, or individual Random Forest member trees.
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

      {/* Algorithm Selector + Hyperparameter Controls */}
      <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold text-lab-text">
              Estimator &amp; hyperparameters
            </h3>
          </div>

          <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-lab-border bg-lab-bg/70 p-1">
            {ALGORITHM_OPTIONS.map((opt) => {
              const active = algorithm === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAlgorithm(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-left transition-colors ${
                    active
                      ? "bg-lab-cyan/15 text-lab-cyan"
                      : "text-lab-muted hover:text-lab-text"
                  }`}
                >
                  <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                  <div className="text-[10px] text-lab-dim">{opt.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Hyperparameter Inputs */}
        {algorithm === "linear_regression" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="flex items-center justify-between font-mono text-[11px] text-lab-muted">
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
              <p className="mt-1 text-[10px] text-lab-dim">
                0 uses ordinary least squares; &gt;0 switches to Ridge L2 shrinkage.
              </p>
            </div>

            <div>
              <label className="block font-mono text-[11px] text-lab-muted">
                Intercept term
              </label>
              <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-2 text-xs text-lab-text">
                <input
                  type="checkbox"
                  checked={fitIntercept}
                  onChange={(e) => setFitIntercept(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>fit_intercept ({fitIntercept ? "True" : "False"})</span>
              </label>
            </div>

            <div>
              <label className="block font-mono text-[11px] text-lab-muted">
                random_state
              </label>
              <input
                type="number"
                min={0}
                max={999999}
                value={randomState}
                onChange={(e) => setRandomState(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1.5 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
              algorithm === "random_forest" ? "lg:grid-cols-6" : "lg:grid-cols-5"
            }`}
          >
            {algorithm === "random_forest" && (
              <div>
                <div className="flex items-center justify-between font-mono text-[11px] text-lab-muted">
                  <span>n_estimators</span>
                  <span className="text-lab-cyan tabular-nums">{nEstimators}</span>
                </div>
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
            )}

            {/* max_depth */}
            <div>
              <div className="flex items-center justify-between font-mono text-[11px] text-lab-muted">
                <span>max_depth</span>
                <label className="flex cursor-pointer items-center gap-1 text-[10px] text-lab-muted">
                  <input
                    type="checkbox"
                    checked={!useMaxDepth}
                    onChange={(e) => setUseMaxDepth(!e.target.checked)}
                    className="accent-cyan-400"
                  />
                  None
                </label>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="range"
                  min={1}
                  max={15}
                  disabled={!useMaxDepth}
                  value={maxDepth}
                  onChange={(e) => setMaxDepth(Number(e.target.value))}
                  className="w-full accent-cyan-400 disabled:opacity-35"
                />
                <span className="w-7 text-right font-mono text-xs text-lab-cyan tabular-nums">
                  {useMaxDepth ? maxDepth : "∞"}
                </span>
              </div>
            </div>

            {/* min_samples_split */}
            <div>
              <label className="block font-mono text-[11px] text-lab-muted">
                min_samples_split ({minSamplesSplit})
              </label>
              <input
                type="range"
                min={2}
                max={40}
                value={minSamplesSplit}
                onChange={(e) => setMinSamplesSplit(Number(e.target.value))}
                className="mt-2.5 w-full accent-cyan-400"
              />
            </div>

            {/* min_samples_leaf */}
            <div>
              <label className="block font-mono text-[11px] text-lab-muted">
                min_samples_leaf ({minSamplesLeaf})
              </label>
              <input
                type="range"
                min={1}
                max={25}
                value={minSamplesLeaf}
                onChange={(e) => setMinSamplesLeaf(Number(e.target.value))}
                className="mt-2.5 w-full accent-cyan-400"
              />
            </div>

            {/* criterion */}
            <div>
              <label className="block font-mono text-[11px] text-lab-muted">criterion</label>
              <select
                value={criterion}
                onChange={(e) => setCriterion(e.target.value as TreeCriterion)}
                className="mt-1.5 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
              >
                <option value="squared_error">squared_error</option>
                <option value="friedman_mse">friedman_mse</option>
                <option value="absolute_error">absolute_error</option>
                <option value="poisson">poisson</option>
              </select>
            </div>

            {/* random_state */}
            <div>
              <label className="block font-mono text-[11px] text-lab-muted">random_state</label>
              <input
                type="number"
                min={0}
                max={999999}
                value={randomState}
                onChange={(e) => setRandomState(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1.5 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-lab-border pt-3">
          <p className="text-[11px] text-lab-muted">
            Pipeline: <code className="text-lab-cyan">ColumnTransformer(train-only)</code> →{" "}
            <code className="text-lab-violet">{selectedAlgoLabel}</code>
          </p>
          <button
            type="button"
            disabled={trainMutation.isPending}
            onClick={() => trainMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-lab-cyan px-4 py-2 text-xs font-semibold text-lab-bg transition-colors hover:bg-cyan-300 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {trainMutation.isPending
              ? "Fitting Model..."
              : data.trained
                ? `Fit ${selectedAlgoLabel}`
                : `Train ${selectedAlgoLabel}`}
          </button>
        </div>

        {trainMutation.isError && (
          <div className="mt-3">
            <ErrorState
              title="Training failed"
              message={
                trainMutation.error instanceof Error
                  ? trainMutation.error.message
                  : "Model fit error"
              }
            />
          </div>
        )}
      </section>

      {/* Trained Results */}
      {!data.trained ? (
        <EmptyState
          title="No model trained yet"
          description="Select an algorithm above and click Train to fit a real Scikit-learn pipeline on your prepared training split."
        />
      ) : (
        <>
          {/* Model Telemetry Strip */}
          <div className="grid grid-cols-2 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">Duration</div>
              <div className="mt-1 font-mono text-base font-semibold text-lab-text tabular-nums">
                {data.training_duration_ms?.toFixed(1)} ms
              </div>
            </div>

            {trainedAlgorithm === "linear_regression" ? (
              <>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-lab-dim">Intercept</div>
                  <div className="mt-1 font-mono text-base font-semibold text-lab-cyan tabular-nums">
                    ${Math.round(data.intercept ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-lab-dim">Coefficients</div>
                  <div className="mt-1 font-mono text-base font-semibold text-lab-text tabular-nums">
                    {data.coefficients.length} features
                  </div>
                </div>
              </>
            ) : trainedAlgorithm === "random_forest" ? (
              <>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-lab-dim">Ensemble trees</div>
                  <div className="mt-1 font-mono text-base font-semibold text-lab-cyan tabular-nums">
                    {data.n_estimators ?? 0}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-lab-dim">Avg depth / Leaves</div>
                  <div className="mt-1 font-mono text-base font-semibold text-lab-text tabular-nums">
                    {data.tree_depth} / {data.leaf_count.toLocaleString()}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-lab-dim">Tree depth</div>
                  <div className="mt-1 font-mono text-base font-semibold text-lab-cyan tabular-nums">
                    {data.tree_depth}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-lab-dim">Nodes / leaves</div>
                  <div className="mt-1 font-mono text-base font-semibold text-lab-text tabular-nums">
                    {data.node_count} / {data.leaf_count}
                  </div>
                </div>
              </>
            )}

            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">Train samples</div>
              <div className="mt-1 font-mono text-base font-semibold text-lab-text tabular-nums">
                {data.training_samples}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">Train / Test R²</div>
              <div className="mt-1 font-mono text-base font-semibold text-lab-emerald tabular-nums">
                {data.train_r2?.toFixed(3)} / {data.test_r2?.toFixed(3)}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-lab-dim">Test RMSE</div>
              <div className="mt-1 font-mono text-base font-semibold text-lab-violet tabular-nums">
                ${Math.round(data.test_rmse ?? 0).toLocaleString()}
              </div>
            </div>
          </div>

          {/* LINEAR / RIDGE: Signed Feature Coefficients */}
          {trainedAlgorithm === "linear_regression" ? (
            <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-lab-cyan" />
                  <h3 className="text-xs font-semibold text-lab-text">
                    Learned feature coefficients ($ impact per unit)
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-lab-muted tabular-nums">
                  Base intercept: ${Math.round(data.intercept ?? 0).toLocaleString()} · Cyan =
                  positive · Rose = negative
                </span>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topCoefficients}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={(v: number) =>
                        `${v >= 0 ? "+" : ""}$${Math.round(v / 1000)}k`
                      }
                      tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                    />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={165}
                      tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }}
                    />
                    <ReferenceLine x={0} stroke="#475569" />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      cursor={BAR_CURSOR}
                      formatter={(value: number) => [
                        `${value >= 0 ? "+" : ""}$${Math.round(value).toLocaleString()} / unit`,
                        "Coefficient",
                      ]}
                    />
                    <Bar dataKey="coefficient" radius={[4, 4, 4, 4]}>
                      {topCoefficients.map((item) => (
                        <Cell
                          key={item.feature}
                          fill={item.coefficient >= 0 ? "#22d3ee" : "#fb7185"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          ) : (
            <>
              {/* TREE / FOREST: Decision Path Observation Selector & Member Tree Picker */}
              <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Route className="h-4 w-4 text-lab-amber" />
                    <h3 className="text-xs font-semibold text-lab-text">
                      {trainedAlgorithm === "random_forest"
                        ? "Forest tree inspector & observation path (Tree #1)"
                        : "Highlight real observation decision path"}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {trainedAlgorithm === "random_forest" && (data.n_estimators ?? 0) > 1 && (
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
                      disabled={trainedAlgorithm === "random_forest" && forestTreeIndex > 0}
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
                    {loadingPath && (
                      <span className="font-mono text-[10px] text-lab-amber">Tracing...</span>
                    )}
                  </div>
                </div>

                {decisionPath && forestTreeIndex === 0 && (
                  <div className="mt-3 space-y-2.5 border-t border-lab-border pt-3">
                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                      <StatusBadge tone="cyan">
                        Actual: ${decisionPath.actual_price.toLocaleString()}
                      </StatusBadge>
                      <StatusBadge tone="emerald">
                        {trainedAlgorithm === "random_forest" ? "Ensemble Pred" : "Predicted"}: $
                        {decisionPath.predicted_price.toLocaleString()}
                      </StatusBadge>
                      <StatusBadge tone="amber">
                        Residual: {decisionPath.residual >= 0 ? "+" : ""}$
                        {decisionPath.residual.toLocaleString()}
                      </StatusBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      {decisionPath.steps.map((step, idx) => (
                        <span
                          key={step.node_id}
                          className={`rounded-md border px-2 py-1 ${
                            step.is_leaf
                              ? "border-lab-emerald/40 bg-lab-emerald/10 text-lab-emerald"
                              : "border-lab-amber/35 bg-lab-amber/10 text-lab-amber"
                          }`}
                        >
                          {idx + 1}. {step.rule_text}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Interactive D3 Tree Visualiser + Selected Node Inspector */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="xl:col-span-9">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-lab-cyan" />
                      <h3 className="text-xs font-semibold text-lab-text">
                        {trainedAlgorithm === "random_forest"
                          ? `Random Forest member tree #${forestTreeIndex + 1} topology (zoom, pan & click nodes)`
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

                {/* Selected Node Inspector */}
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
                          {selectedNode.is_leaf ? "LEAF" : "SPLIT"} · Depth {selectedNode.depth}
                        </StatusBadge>
                      </div>

                      {selectedNode.is_leaf ? (
                        <div className="rounded-lg border border-lab-emerald/30 bg-lab-emerald/10 p-3">
                          <div className="font-mono text-[10px] uppercase text-lab-emerald">
                            Leaf Prediction
                          </div>
                          <div className="mt-1 font-mono text-xl font-semibold text-lab-emerald tabular-nums">
                            ${selectedNode.predicted_value.toLocaleString()}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-lab-cyan/30 bg-lab-cyan/10 p-3">
                          <div className="font-mono text-[10px] uppercase text-lab-cyan">
                            Split Rule
                          </div>
                          <div className="mt-1 font-mono text-xs font-semibold text-lab-text">
                            {selectedNode.split_rule}
                          </div>
                          <div className="mt-1.5 font-mono text-[10px] text-lab-muted">
                            True (≤) → Node #{selectedNode.left_child_id}
                            <br />
                            False (&gt;) → Node #{selectedNode.right_child_id}
                          </div>
                        </div>
                      )}

                      <dl className="space-y-2 font-mono text-[11px] tabular-nums">
                        <div className="flex justify-between border-b border-lab-border/60 pb-1.5">
                          <dt className="text-lab-dim">Samples</dt>
                          <dd className="text-lab-text">{selectedNode.samples}</dd>
                        </div>
                        <div className="flex justify-between border-b border-lab-border/60 pb-1.5">
                          <dt className="text-lab-dim">Node Value</dt>
                          <dd className="text-lab-cyan">
                            ${selectedNode.predicted_value.toLocaleString()}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-lab-dim">
                            {data.hyperparameters?.criterion ?? "Criterion"} loss
                          </dt>
                          <dd className="text-lab-amber">
                            {selectedNode.impurity.toLocaleString()}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-lab-muted">
                      Click any node in the tree to inspect its split rule, sample count, and loss.
                    </p>
                  )}
                </aside>
              </div>
            </>
          )}

          {/* Feature Importance Chart (works for all 3 algorithms) */}
          <section className="rounded-xl border border-lab-border bg-lab-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-lab-violet" />
                <h3 className="text-xs font-semibold text-lab-text">
                  {trainedAlgorithm === "linear_regression"
                    ? "Standardized feature importance (|coefficient × feature std|)"
                    : `Feature importance (${data.hyperparameters?.criterion ?? "criterion"} reduction)`}
                </h3>
              </div>
              <span className="font-mono text-[10px] text-lab-dim">
                Sum = 1.00 across active features
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topImportances}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, "auto"]}
                    tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="feature"
                    width={165}
                    tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={BAR_CURSOR}
                    formatter={(value: number) => [`${(value * 100).toFixed(2)}%`, "Importance"]}
                  />
                  <Bar dataKey="importance" fill="#818cf8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
