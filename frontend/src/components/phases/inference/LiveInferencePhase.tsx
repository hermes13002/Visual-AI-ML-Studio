import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
  Maximize2,
  Play,
  Route,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import { runLiveInferenceApi } from "../../../api/evaluationInference";
import type { LiveInferenceResponse } from "../../../types/evaluationInference";
import type { ExperimentSession } from "../../../types/experiment";
import type { TreeNodeData } from "../../../types/modelTraining";
import { EmptyState, ErrorState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { DecisionTreeVisualizer } from "../model-training/DecisionTreeVisualizer";

interface LiveInferencePhaseProps {
  session: ExperimentSession;
}

const LOCATIONS = ["Downtown", "Midtown", "Suburb", "Waterfront", "Rural"];

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "8px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

const PROPERTY_PRESETS = [
  {
    label: "Compact Rural",
    area_sqm: 72,
    bedrooms: 2,
    bathrooms: 1,
    property_age: 38,
    location: "Rural",
    distance_to_city_centre: 29.0,
  },
  {
    label: "Family Suburb",
    area_sqm: 155,
    bedrooms: 3,
    bathrooms: 2,
    property_age: 14,
    location: "Suburb",
    distance_to_city_centre: 12.5,
  },
  {
    label: "Luxury Waterfront",
    area_sqm: 235,
    bedrooms: 4,
    bathrooms: 3,
    property_age: 3,
    location: "Waterfront",
    distance_to_city_centre: 3.8,
  },
];

export function LiveInferencePhase({ session }: LiveInferencePhaseProps) {
  const queryClient = useQueryClient();

  const [areaSqm, setAreaSqm] = useState(145);
  const [bedrooms, setBedrooms] = useState(3);
  const [bathrooms, setBathrooms] = useState(2);
  const [propertyAge, setPropertyAge] = useState(10);
  const [location, setLocation] = useState("Midtown");
  const [distanceKm, setDistanceKm] = useState(5.2);

  const [result, setResult] = useState<LiveInferenceResponse | null>(null);
  const [selectedNode, setSelectedNode] = useState<TreeNodeData | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const predictMutation = useMutation({
    mutationFn: () =>
      runLiveInferenceApi(session.session_id, {
        area_sqm: areaSqm,
        bedrooms,
        bathrooms,
        property_age: propertyAge,
        location,
        distance_to_city_centre: distanceKm,
      }),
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
    if (!Number.isFinite(areaSqm) || areaSqm <= 0 || areaSqm > 2000) {
      setValidationError("Area must be between 1 and 2,000 sqm.");
      return;
    }
    if (!Number.isInteger(bedrooms) || bedrooms < 1 || bedrooms > 20) {
      setValidationError("Bedrooms must be an integer between 1 and 20.");
      return;
    }
    if (!Number.isFinite(bathrooms) || bathrooms < 1 || bathrooms > 20) {
      setValidationError("Bathrooms must be between 1 and 20.");
      return;
    }
    if (!Number.isFinite(propertyAge) || propertyAge < 0 || propertyAge > 200) {
      setValidationError("Property age must be between 0 and 200 years.");
      return;
    }
    if (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 200) {
      setValidationError("Distance to city centre must be between 0 and 200 km.");
      return;
    }
    setValidationError(null);
    predictMutation.mutate();
  };

  const applyPreset = (preset: (typeof PROPERTY_PRESETS)[number]) => {
    setAreaSqm(preset.area_sqm);
    setBedrooms(preset.bedrooms);
    setBathrooms(preset.bathrooms);
    setPropertyAge(preset.property_age);
    setLocation(preset.location);
    setDistanceKm(preset.distance_to_city_centre);
    setValidationError(null);
  };

  if (!session.model_status.trained) {
    return (
      <ErrorState
        title="No trained model available"
        message="Train a model in Phase 6 before running live inference."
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
            <span className="text-lab-violet">
              {session.model_status.algorithm} · Test R² {session.model_status.test_r2?.toFixed(3)}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-lab-text">
            Live House-Price Inference &amp; Explainability
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-lab-muted">
            Enter property characteristics below to run your experiment&apos;s active fitted
            pipeline live, or open the dedicated full-screen studio for real-time slider streaming.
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

      {/* Input Form + Prediction Readout */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-lab-border bg-lab-surface p-5 xl:col-span-5"
        >
          <div className="mb-3 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold text-lab-text">Property input features</h3>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] text-lab-dim">Presets:</span>
            {PROPERTY_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-md border border-lab-borderStrong bg-lab-elevated px-2.5 py-0.5 font-mono text-[10px] text-lab-muted transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[10px] text-lab-muted">Area (sqm)</label>
              <input
                type="number"
                required
                min={10}
                max={1500}
                step={1}
                value={areaSqm}
                onChange={(e) => setAreaSqm(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] text-lab-muted">Location</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              >
                {LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[10px] text-lab-muted">Bedrooms</label>
              <input
                type="number"
                required
                min={1}
                max={10}
                step={1}
                value={bedrooms}
                onChange={(e) => setBedrooms(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] text-lab-muted">Bathrooms</label>
              <input
                type="number"
                required
                min={1}
                max={10}
                step={1}
                value={bathrooms}
                onChange={(e) => setBathrooms(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] text-lab-muted">
                Property age (yrs)
              </label>
              <input
                type="number"
                required
                min={0}
                max={150}
                step={1}
                value={propertyAge}
                onChange={(e) => setPropertyAge(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] text-lab-muted">
                Distance to centre (km)
              </label>
              <input
                type="number"
                required
                min={0}
                max={100}
                step={0.1}
                value={distanceKm}
                onChange={(e) => setDistanceKm(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-lab-borderStrong bg-lab-bg px-3 py-1.5 font-mono text-xs text-lab-text"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={predictMutation.isPending}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-lab-cyan px-4 py-2.5 text-xs font-semibold text-lab-bg transition-colors hover:bg-cyan-300 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {predictMutation.isPending ? "Running Fitted Pipeline..." : "Predict House Price"}
          </button>

          {validationError && (
            <div className="mt-3 rounded-lg border border-lab-amber/40 bg-lab-amber/10 px-3 py-2 text-xs text-lab-amber">
              {validationError}
            </div>
          )}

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

        {/* Prediction Result & Model Explainability */}
        <section className="rounded-xl border border-lab-border bg-lab-surface p-5 xl:col-span-7">
          {!result ? (
            <EmptyState
              title="Submit inputs to run live inference"
              description="The active fitted pipeline will compute an exact price prediction and explain how it arrived at the result."
            />
          ) : (
            <div className="space-y-4">
              {/* Hero Prediction */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-lab-emerald/35 bg-lab-emerald/10 p-4">
                <div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-emerald">
                    Predicted synthetic house price · {result.algorithm_label}
                  </div>
                  <div className="mt-1 font-mono text-3xl font-bold text-lab-emerald tabular-nums">
                    ${Math.round(result.predicted_price).toLocaleString()}
                  </div>
                </div>

                {result.algorithm === "linear_regression" ? (
                  <div className="space-y-1 text-right font-mono text-[11px] tabular-nums">
                    <div>
                      Base intercept:{" "}
                      <strong className="text-lab-cyan">
                        ${Math.round(result.linear_intercept ?? 0).toLocaleString()}
                      </strong>
                    </div>
                    <div className="text-lab-muted">
                      Active terms: <strong>{result.linear_contributions.length}</strong>
                    </div>
                  </div>
                ) : result.algorithm === "random_forest" ? (
                  <div className="space-y-1 text-right font-mono text-[11px] tabular-nums">
                    <div>
                      Ensemble spread:{" "}
                      <strong className="text-lab-cyan">
                        ${Math.round(result.forest_prediction_min ?? 0).toLocaleString()} – $
                        {Math.round(result.forest_prediction_max ?? 0).toLocaleString()}
                      </strong>
                    </div>
                    <div className="text-lab-muted">
                      {result.forest_tree_count} trees · Std ±$
                      {Math.round(result.forest_prediction_std ?? 0).toLocaleString()}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1 text-right font-mono text-[11px] tabular-nums">
                    <div>
                      Final leaf:{" "}
                      <strong className="text-lab-cyan">Node #{result.final_leaf_node_id}</strong>
                    </div>
                    <div className="text-lab-muted">
                      Leaf samples: <strong>{result.leaf_samples}</strong> · Loss:{" "}
                      <strong>{(result.leaf_impurity ?? 0).toLocaleString()}</strong>
                    </div>
                  </div>
                )}
              </div>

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

              {/* Algorithm-specific Explanation List */}
              {result.algorithm === "linear_regression" ? (
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-lab-cyan" />
                    <h4 className="text-xs font-semibold text-lab-text">
                      Additive price breakdown (intercept + feature contributions)
                    </h4>
                  </div>
                  <ol className="space-y-1.5 font-mono text-[11px] tabular-nums">
                    <li className="flex items-center justify-between rounded-lg border border-lab-border bg-lab-bg/70 px-3 py-1.5">
                      <span className="text-lab-muted">Base intercept</span>
                      <span className="font-semibold text-lab-text">
                        ${Math.round(result.linear_intercept ?? 0).toLocaleString()}
                      </span>
                    </li>
                    {result.linear_contributions.slice(0, 8).map((c) => (
                      <li
                        key={c.feature}
                        className="flex items-center justify-between gap-2 rounded-lg border border-lab-border bg-lab-bg/70 px-3 py-1.5"
                      >
                        <span className="truncate text-lab-text">
                          {c.feature}{" "}
                          <span className="text-lab-dim">
                            ({c.value} × {c.coefficient >= 0 ? "+" : ""}$
                            {Math.round(c.coefficient).toLocaleString()})
                          </span>
                        </span>
                        <span
                          className={`shrink-0 font-semibold ${
                            c.contribution >= 0 ? "text-lab-cyan" : "text-lab-rose"
                          }`}
                        >
                          {c.contribution >= 0 ? "+" : ""}$
                          {Math.round(c.contribution).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <Route className="h-4 w-4 text-lab-amber" />
                    <h4 className="text-xs font-semibold text-lab-text">
                      {result.algorithm === "random_forest"
                        ? `Member Tree #1 decision path (${result.steps.length} visited nodes)`
                        : `Actual model decision path (${result.steps.length} visited nodes)`}
                    </h4>
                  </div>
                  <ol className="space-y-1.5 font-mono text-[11px]">
                    {result.steps.map((step, idx) => (
                      <li
                        key={step.node_id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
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
                        <span className="shrink-0 text-[10px] text-lab-dim tabular-nums">
                          n={step.samples}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Visualisation: Additive Bar Chart (Linear) OR Animated Decision Tree (Tree/Forest) */}
      {result && result.algorithm === "linear_regression" && (
        <section className="rounded-xl border border-lab-border bg-lab-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-lab-cyan" />
              <h3 className="text-xs font-semibold text-lab-text">
                Live feature contribution chart ($ added or subtracted from base price)
              </h3>
            </div>
            <span className="font-mono text-[11px] text-lab-emerald tabular-nums">
              Total = ${Math.round(result.predicted_price).toLocaleString()}
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={result.linear_contributions.slice(0, 12)}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => `${v >= 0 ? "+" : ""}$${Math.round(v / 1000)}k`}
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
                  formatter={(v: number) => [
                    `${v >= 0 ? "+" : ""}$${Math.round(v).toLocaleString()}`,
                    "Price impact",
                  ]}
                />
                <Bar dataKey="contribution" radius={[4, 4, 4, 4]}>
                  {result.linear_contributions.slice(0, 12).map((item) => (
                    <Cell
                      key={item.feature}
                      fill={item.contribution >= 0 ? "#22d3ee" : "#fb7185"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {result && result.tree_nodes.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-lab-amber" />
              <h3 className="text-xs font-semibold text-lab-text">
                {result.algorithm === "random_forest"
                  ? "Live Random Forest Member Tree #1 path highlight"
                  : "Live decision tree path highlight"}
              </h3>
            </div>
            {selectedNode && (
              <span className="font-mono text-[11px] text-lab-muted">
                Selected: Node #{selectedNode.node_id} (
                {selectedNode.is_leaf ? "Leaf" : selectedNode.split_rule})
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
