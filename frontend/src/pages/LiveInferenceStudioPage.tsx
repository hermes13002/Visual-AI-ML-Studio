import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { ArrowLeft, Cpu, Layers, Radio, Route, Sliders, TrendingUp } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  fetchInferenceSchema,
  runDynamicInferenceApi,
} from "../api/evaluationInference";
import { fetchExperimentSession } from "../api/experiments";
import { DecisionTreeVisualizer } from "../components/phases/model-training/DecisionTreeVisualizer";
import { ErrorState, LoadingState } from "../components/ui/StateFeedback";
import { ThemeToggleButton } from "../components/ui/ThemeToggleButton";
import type { LiveInferenceResponse } from "../types/evaluationInference";
import type { TreeNodeData } from "../types/modelTraining";
import { useChartTheme } from "../utils/chartTheme";

export function LiveInferenceStudioPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const queryClient = useQueryClient();
  const chartTheme = useChartTheme();

  const [inputs, setInputs] = useState<Record<string, string | number | null>>({});
  const [inputsReady, setInputsReady] = useState(false);
  const [result, setResult] = useState<LiveInferenceResponse | null>(null);
  const [selectedNode, setSelectedNode] = useState<TreeNodeData | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [inferenceError, setInferenceError] = useState<string | null>(null);
  const [animCounter, setAnimCounter] = useState(0);

  const requestSeqRef = useRef(0);

  const {
    data: session,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => fetchExperimentSession(sessionId!),
    enabled: Boolean(sessionId),
  });

  const isModelTrained = Boolean(session?.model_status.trained);

  const { data: schema, isLoading: loadingSchema } = useQuery({
    queryKey: ["inference-schema", sessionId, session?.model_status.algorithm],
    queryFn: () => fetchInferenceSchema(sessionId!),
    enabled: Boolean(sessionId && isModelTrained),
  });

  useEffect(() => {
    if (!schema) return;
    const defaults: Record<string, string | number | null> = {};
    for (const f of schema.fields) {
      defaults[f.name] = f.default;
    }
    setInputs(defaults);
    setInputsReady(true);
  }, [schema]);

  // Live reactive streaming: debounced ~80ms whenever any slider or option changes
  useEffect(() => {
    if (!sessionId || !isModelTrained || !inputsReady) return;

    const timer = window.setTimeout(() => {
      const seq = ++requestSeqRef.current;
      setIsStreaming(true);
      setInferenceError(null);

      runDynamicInferenceApi(sessionId, inputs)
        .then((res) => {
          if (seq !== requestSeqRef.current) return;
          setResult((prev) => {
            const prevPath = prev?.node_ids.join(",") ?? "";
            const nextPath = res.node_ids.join(",");
            if (prevPath !== nextPath) {
              setAnimCounter((c) => c + 1);
            }
            return res;
          });
          queryClient.setQueryData(["session", sessionId], res.session);
          const leaf =
            res.final_leaf_node_id !== null
              ? res.tree_nodes.find((n) => n.node_id === res.final_leaf_node_id) ?? null
              : null;
          setSelectedNode(leaf);
        })
        .catch((err: unknown) => {
          if (seq !== requestSeqRef.current) return;
          setInferenceError(err instanceof Error ? err.message : "Live inference failed");
        })
        .finally(() => {
          if (seq === requestSeqRef.current) {
            setIsStreaming(false);
          }
        });
    }, 80);

    return () => window.clearTimeout(timer);
  }, [sessionId, isModelTrained, inputsReady, inputs, queryClient]);

  if (!sessionId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lab-bg p-6">
        <ErrorState title="Missing session" message="No experiment session ID was provided." />
      </div>
    );
  }

  if (isLoading || loadingSchema) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lab-bg p-6">
        <div className="w-full max-w-md">
          <LoadingState label="Opening Full-Screen Live Inference Studio..." />
        </div>
      </div>
    );
  }

  if (isError || !session || !schema) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-lab-bg p-6">
        <div className="w-full max-w-lg">
          <ErrorState
            title="Studio unavailable"
            message={error instanceof Error ? error.message : "Train a model in Phase 6 first."}
            onRetry={() => refetch()}
          />
        </div>
        <Link
          to={session ? `/workspace/${session.session_id}` : "/"}
          className="rounded-lg border border-lab-cyan/40 bg-lab-cyan/10 px-4 py-2 text-xs font-semibold text-lab-cyan"
        >
          ← Return
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-lab-bg text-lab-text lg:h-screen lg:overflow-hidden">
      {/* Compact Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border bg-lab-surface/95 px-4 py-2.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link
            to={`/workspace/${session.session_id}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-lab-borderStrong bg-lab-elevated px-2.5 py-1.5 text-xs font-medium text-lab-muted transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Workspace
          </Link>

          <div className="h-5 w-px bg-lab-border" />

          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-lab-cyan" />
            <h1 className="text-sm font-semibold tracking-tight text-lab-text">
              Live Inference Studio
            </h1>
            <span className="text-lab-borderStrong">/</span>
            <span className="font-mono text-xs font-semibold text-lab-cyan">
              {session.experiment_code}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
          <span
            className={`inline-flex items-center gap-1.5 ${isStreaming ? "text-lab-amber" : "text-lab-emerald"}`}
          >
            <Radio className={`h-3 w-3 ${isStreaming ? "animate-ping" : "animate-pulse"}`} />
            {isStreaming ? "Updating..." : "Live stream"}
          </span>
          <span className="text-lab-borderStrong">/</span>
          <span className="text-lab-muted">{schema.algorithm_label}</span>
          {session.model_status.primary_metric_value !== null && (
            <>
              <span className="text-lab-borderStrong">/</span>
              <span className="text-lab-violet">
                {session.model_status.primary_metric_name}{" "}
                {session.task_type === "classification"
                  ? `${(session.model_status.primary_metric_value * 100).toFixed(1)}%`
                  : session.model_status.primary_metric_value.toFixed(3)}
              </span>
            </>
          )}
          <ThemeToggleButton />
        </div>
      </header>

      {/* Main Split: Docked Dynamic Sliders + Expansive Live Canvas */}
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col border-b border-lab-border bg-lab-surface lg:w-[360px] lg:border-b-0 lg:border-r">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {/* Live Prediction Hero */}
            <div className="border-b border-lab-border pb-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-lab-muted">
                  {schema.task_type === "classification"
                    ? `Predicted ${schema.target_column ?? "class"}`
                    : schema.task_type === "clustering"
                      ? "Assigned cluster"
                      : `Predicted ${schema.target_column ?? "value"}`}
                </span>
                <span className="font-mono text-[10px] text-lab-cyan">{schema.task_type}</span>
              </div>
              <div className="mt-1 font-mono text-3xl font-bold tracking-tight text-lab-emerald tabular-nums">
                {!result
                  ? "—"
                  : result.task_type === "classification"
                    ? result.predicted_label
                    : result.task_type === "clustering"
                      ? result.assigned_cluster === -1
                        ? "Noise (-1)"
                        : `Cluster #${result.assigned_cluster}`
                      : schema.target_column === "price"
                        ? `$${Math.round(result.predicted_price).toLocaleString()}`
                        : result.predicted_price.toLocaleString()}
              </div>
              <p className="mt-1 text-[11px] text-lab-muted">
                Streams live from {schema.algorithm_label} as you move any control.
              </p>
            </div>

            {inferenceError && <ErrorState title="Inference error" message={inferenceError} />}

            {/* Dynamic Auto-Generated Sliders & Pills */}
            <div className="space-y-3.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-lab-text">
                <Sliders className="h-3.5 w-3.5 text-lab-cyan" />
                Input features ({schema.fields.length})
              </div>

              {schema.fields.map((field) => {
                const val = inputs[field.name] ?? field.default;
                if (field.kind === "categorical") {
                  return (
                    <div key={field.name}>
                      <label className="block font-mono text-[11px] text-lab-muted">{field.name}</label>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {field.options.slice(0, 10).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setInputs((prev) => ({ ...prev, [field.name]: opt }))}
                            className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                              String(val) === opt
                                ? "border-lab-violet/60 bg-lab-violet/20 font-semibold text-lab-violet"
                                : "border-lab-border bg-lab-surface text-lab-muted hover:text-lab-text"
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }

                const minV = field.min ?? 0;
                const maxV = field.max ?? 100;
                const stepV = field.step ?? (field.kind === "integer" ? 1 : 0.1);
                return (
                  <div key={field.name}>
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <label className="truncate text-lab-muted">{field.name}</label>
                      <span className="font-semibold text-lab-cyan tabular-nums">
                        {typeof val === "number" ? val.toLocaleString() : String(val ?? 0)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={minV}
                      max={maxV}
                      step={stepV}
                      value={Number(val ?? minV)}
                      onChange={(e) =>
                        setInputs((prev) => ({ ...prev, [field.name]: Number(e.target.value) }))
                      }
                      className="mt-1.5 w-full accent-cyan-400"
                    />
                  </div>
                );
              })}
            </div>

            {/* Live Decision Path Feed */}
            {result && result.steps.length > 0 && (
              <div className="space-y-2 border-t border-lab-border pt-4">
                <div className="flex items-center justify-between text-xs font-medium text-lab-text">
                  <span className="flex items-center gap-1.5">
                    <Route className="h-3.5 w-3.5 text-lab-amber" />
                    Decision path
                  </span>
                  <span className="font-mono text-[10px] text-lab-dim">{result.steps.length} nodes</span>
                </div>
                <ol className="divide-y divide-lab-border/70 font-mono text-[11px]">
                  {result.steps.map((step, idx) => (
                    <li
                      key={step.node_id}
                      className={`py-1.5 ${step.is_leaf ? "font-semibold text-lab-emerald" : "text-lab-text"}`}
                    >
                      <span className="mr-1.5 text-lab-dim">{idx + 1}.</span>
                      <span className="mr-1.5 text-lab-cyan">[#{step.node_id}]</span>
                      {step.rule_text}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </aside>

        {/* Right: Expansive Live Explainability Canvas */}
        <main className="relative flex flex-1 flex-col p-4 lg:h-full lg:min-h-0">
          {!result ? (
            <div className="flex flex-1 items-center justify-center">
              <LoadingState label="Initializing live inference stream..." />
            </div>
          ) : result.tree_nodes.length > 0 ? (
            <DecisionTreeVisualizer
              nodes={result.tree_nodes}
              selectedNodeId={selectedNode?.node_id ?? result.final_leaf_node_id}
              highlightedNodeIds={result.node_ids}
              onSelectNode={(n) => setSelectedNode(n)}
              animatePath
              animationKey={animCounter}
              fullHeight
            />
          ) : result.linear_contributions.length > 0 ? (
            <div className="flex flex-1 flex-col rounded-xl border border-lab-border bg-lab-surface p-5">
              <div className="mb-4 flex items-center justify-between border-b border-lab-border pb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-lab-cyan" />
                  <h2 className="text-sm font-semibold text-lab-text">
                    Live Additive Feature Contributions ({result.algorithm_label})
                  </h2>
                </div>
                <span className="font-mono text-xs text-lab-muted tabular-nums">
                  Intercept: {result.linear_intercept?.toLocaleString()}
                </span>
              </div>
              <div className="min-h-[380px] flex-1 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.linear_contributions.slice(0, 14)}
                    layout="vertical"
                    margin={{ top: 8, right: 32, left: 24, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} horizontal={false} />
                    <XAxis type="number" tick={{ fill: chartTheme.axisTick, fontSize: 11 }} />
                    <YAxis type="category" dataKey="feature" width={180} tick={{ fill: chartTheme.axisLabel, fontSize: 11 }} />
                    <ReferenceLine x={0} stroke={chartTheme.refLineStroke} />
                    <Tooltip contentStyle={chartTheme.tooltipStyle} cursor={chartTheme.barCursor} />
                    <Bar dataKey="contribution" radius={[5, 5, 5, 5]}>
                      {result.linear_contributions.slice(0, 14).map((item) => (
                        <Cell key={item.feature} fill={item.contribution >= 0 ? chartTheme.primary : chartTheme.rose} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : result.task_type === "classification" && result.class_probabilities.length > 0 ? (
            <div className="flex flex-1 flex-col justify-center rounded-xl border border-lab-border bg-lab-surface p-8">
              <h2 className="text-sm font-semibold text-lab-text">
                Live Class Probability Distribution ({result.algorithm_label})
              </h2>
              <p className="mt-1 text-xs text-lab-muted">
                Adjust any slider on the left to watch class probabilities respond in real time.
              </p>
              <div className="mt-6 space-y-4">
                {result.class_probabilities.map((cp) => (
                  <div key={cp.label} className="space-y-1.5 font-mono text-sm">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-semibold text-lab-text">{cp.label}</span>
                      <span className="text-lab-cyan">{(cp.probability * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-4 w-full overflow-hidden rounded-full bg-lab-elevated">
                      <div
                        className="h-full rounded-full bg-lab-cyan transition-all duration-200"
                        style={{ width: `${Math.max(2, cp.probability * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-center rounded-xl border border-lab-border bg-lab-surface p-8">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-lab-cyan" />
                <h2 className="text-sm font-semibold text-lab-text">
                  Live Cluster Centroid Distances ({result.algorithm_label})
                </h2>
              </div>
              <p className="mt-1 text-xs text-lab-muted">
                Lower distance indicates a closer match in scaled feature space.
              </p>
              <div className="mt-6 space-y-3 font-mono text-xs tabular-nums">
                {result.centroid_distances.map((cd, idx) => (
                  <div
                    key={cd.cluster}
                    className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                      idx === 0
                        ? "border-lab-emerald/50 bg-lab-emerald/10 text-lab-emerald"
                        : "border-lab-border bg-lab-bg/70 text-lab-muted"
                    }`}
                  >
                    <span className="font-semibold">
                      Cluster #{cd.cluster} {idx === 0 ? "· Assigned" : ""}
                    </span>
                    <span>Euclidean d = {cd.distance.toFixed(3)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
