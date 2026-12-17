import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, CheckCircle2, Layers, Table2 } from "lucide-react";
import { configureSplitting, fetchSplittingState } from "../../../api/splittingFeatures";
import type { ExperimentSession } from "../../../types/experiment";
import { formatVisibleWhitespace } from "../../../utils/formatters";
import { ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";

interface SplittingPreprocessingPhaseProps {
  session: ExperimentSession;
  onNavigateToFeatures: () => void;
}

type Phase4Tab = "distributions" | "transformations" | "matrix";

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "6px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

export function SplittingPreprocessingPhase({
  session,
  onNavigateToFeatures,
}: SplittingPreprocessingPhaseProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Phase4Tab>("distributions");
  const [trainPct, setTrainPct] = useState(80);
  const [randomSeed, setRandomSeed] = useState(42);
  const [shuffle, setShuffle] = useState(true);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["splitting-state", session.session_id],
    queryFn: () => fetchSplittingState(session.session_id),
  });

  useEffect(() => {
    if (data) {
      setTrainPct(data.config.train_pct);
      setRandomSeed(data.config.random_seed);
      setShuffle(data.config.shuffle);
    }
  }, [data]);

  const configureMutation = useMutation({
    mutationFn: () =>
      configureSplitting(session.session_id, {
        train_pct: trainPct,
        test_pct: 100 - trainPct,
        random_seed: randomSeed,
        shuffle,
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(["splitting-state", session.session_id], res);
      queryClient.setQueryData(["session", session.session_id], res.session);
      queryClient.invalidateQueries({ queryKey: ["features-state", session.session_id] });
    },
  });

  if (isLoading) {
    return <LoadingState label="Preparing train/test split and leakage-safe preprocessor..." />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load Splitting & Preprocessing"
        message={error instanceof Error ? error.message : "Backend request failed"}
        onRetry={() => refetch()}
      />
    );
  }

  const testPct = 100 - trainPct;
  const isCompleted = data.configured;

  const tabs: { id: Phase4Tab; label: string; icon: typeof BarChart3 }[] = [
    { id: "distributions", label: "Split Distributions", icon: BarChart3 },
    {
      id: "transformations",
      label: `Transformations (${data.transformations.length})`,
      icon: Layers,
    },
    {
      id: "matrix",
      label: `Encoded Matrix (${data.encoded_feature_names.length} cols)`,
      icon: Table2,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-lab-text">
              Data Splitting &amp; Preprocessing
            </h2>
            <span className="font-mono text-[11px] text-lab-emerald">
              {isCompleted ? "Split fitted (train-only)" : "Ready to configure"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-lab-dim">
            Separate <code className="text-lab-violet">price</code>, split train/test first, and
            fit imputers and one-hot encoders on training rows only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={configureMutation.isPending}
            onClick={() => configureMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-lab-cyan px-3.5 py-1.5 text-xs font-semibold text-lab-bg transition-colors hover:bg-cyan-300 disabled:opacity-60"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {configureMutation.isPending
              ? "Fitting..."
              : isCompleted
                ? "Re-apply split"
                : "Apply split & complete"}
          </button>

          {isCompleted && (
            <button
              type="button"
              onClick={onNavigateToFeatures}
              className="rounded-lg border border-lab-cyan/40 bg-lab-cyan/10 px-3 py-1.5 text-xs font-semibold text-lab-cyan hover:bg-lab-cyan/20"
            >
              Proceed to Feature Engineering →
            </button>
          )}
        </div>
      </div>

      {/* Compact Inline Split Controls + Resulting Counts Strip */}
      <section className="overflow-hidden rounded-lg border border-lab-border bg-lab-surface">
        <div className="grid grid-cols-1 gap-4 border-b border-lab-border bg-lab-elevated/35 px-4 py-3 md:grid-cols-12 md:items-center">
          <div className="md:col-span-6">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-lab-cyan">Train {trainPct}%</span>
              <span className="text-lab-violet">Test {testPct}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={90}
              step={5}
              value={trainPct}
              onChange={(e) => setTrainPct(Number(e.target.value))}
              className="mt-1.5 w-full accent-cyan-400"
            />
          </div>

          <div className="flex items-center gap-2 md:col-span-3">
            <label className="text-xs text-lab-muted">Seed</label>
            <input
              type="number"
              min={0}
              max={999999}
              value={randomSeed}
              onChange={(e) => setRandomSeed(Math.max(0, Number(e.target.value) || 0))}
              className="w-24 rounded border border-lab-borderStrong bg-lab-bg px-2.5 py-1 font-mono text-xs text-lab-text"
            />
          </div>

          <div className="md:col-span-3 md:text-right">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-lab-text">
              <input
                type="checkbox"
                checked={shuffle}
                onChange={(e) => setShuffle(e.target.checked)}
                className="rounded border-lab-borderStrong bg-lab-bg accent-cyan-400"
              />
              <span>Shuffle rows</span>
            </label>
          </div>
        </div>

        {/* Divided Record Counts Strip */}
        <div className="grid grid-cols-2 divide-y divide-lab-border sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          <div className="px-4 py-3">
            <div className="text-[11px] text-lab-dim">Usable rows</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-lab-text tabular-nums">
              {data.total_usable_rows}
            </div>
            <div className="text-[11px] text-lab-muted">
              {data.dropped_missing_target_rows > 0
                ? `${data.dropped_missing_target_rows} missing target dropped`
                : "No missing targets"}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-lab-dim">Training set</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-lab-cyan tabular-nums">
              {data.train_rows}
            </div>
            <div className="font-mono text-[11px] text-lab-muted tabular-nums">
              {data.train_pct_actual}% · avg ${Math.round(data.train_target_summary.mean).toLocaleString()}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-lab-dim">Test set</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-lab-violet tabular-nums">
              {data.test_rows}
            </div>
            <div className="font-mono text-[11px] text-lab-muted tabular-nums">
              {data.test_pct_actual}% · avg ${Math.round(data.test_target_summary.mean).toLocaleString()}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-lab-dim">Source features</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-lab-text tabular-nums">
              {data.numeric_features.length + data.categorical_features.length}
            </div>
            <div className="text-[11px] text-lab-muted">
              {data.numeric_features.length} numeric, {data.categorical_features.length} categorical
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-lab-dim">Encoded matrix</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-lab-emerald tabular-nums">
              {data.encoded_feature_names.length} cols
            </div>
            <div className="text-[11px] text-lab-muted">Unscaled · One-hot location</div>
          </div>
        </div>
      </section>

      {configureMutation.isError && (
        <ErrorState
          title="Split configuration failed"
          message={
            configureMutation.error instanceof Error
              ? configureMutation.error.message
              : "Unexpected error"
          }
        />
      )}

      {/* Focused View Tabs */}
      <div className="inline-flex rounded-lg border border-lab-border bg-lab-surface p-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? "bg-lab-elevated text-lab-cyan"
                  : "text-lab-muted hover:text-lab-text"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div key={activeTab} className="animate-phase-in">
        {activeTab === "distributions" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <section className="rounded-lg border border-lab-border bg-lab-surface p-4">
                <h3 className="mb-3 text-xs font-semibold text-lab-text">
                  Target price distribution (Train vs. Test)
                </h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.target_distribution}
                      margin={{ top: 4, right: 8, left: -12, bottom: 26 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1c263b" vertical={false} />
                      <XAxis
                        dataKey="bin_label"
                        angle={-26}
                        textAnchor="end"
                        height={48}
                        interval={0}
                        tick={{ fill: "#a9b8ce", fontSize: 9, fontFamily: "JetBrains Mono" }}
                      />
                      <YAxis
                        tick={{ fill: "#a9b8ce", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="train_count" name="Train" fill="#22d3ee" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="test_count" name="Test" fill="#818cf8" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-lg border border-lab-border bg-lab-surface p-4">
                <h3 className="mb-3 text-xs font-semibold text-lab-text">
                  Location category balance (Train vs. Test)
                </h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.location_distribution}
                      margin={{ top: 4, right: 8, left: -12, bottom: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1c263b" vertical={false} />
                      <XAxis
                        dataKey="location"
                        tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      />
                      <YAxis
                        tick={{ fill: "#a9b8ce", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="train_count" name="Train" fill="#22d3ee" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="test_count" name="Test" fill="#818cf8" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>

            {/* Compact 2-Column Methodology Strip */}
            <div className="grid grid-cols-1 divide-y divide-lab-border overflow-hidden rounded-lg border border-lab-border bg-lab-surface text-xs lg:grid-cols-2 lg:divide-x lg:divide-y-0">
              <div className="p-4">
                <div className="font-medium text-lab-emerald">Zero data leakage guard</div>
                <p className="mt-1 leading-relaxed text-lab-muted">{data.leakage_guard_note}</p>
              </div>
              <div className="p-4">
                <div className="font-medium text-lab-violet">Why feature scaling is omitted</div>
                <p className="mt-1 leading-relaxed text-lab-muted">{data.scaling_explanation}</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === "transformations" && (
          <section className="overflow-hidden rounded-lg border border-lab-border bg-lab-surface">
            <div className="border-b border-lab-border bg-lab-elevated/40 px-4 py-2.5 text-xs font-medium text-lab-text">
              Fitted preprocessing transformations (learned from training rows only)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-lab-border bg-[#0b101b] font-mono text-[10px] text-lab-muted">
                  <tr>
                    <th className="px-4 py-2.5">Source column</th>
                    <th className="px-4 py-2.5">Imputer</th>
                    <th className="px-4 py-2.5">Learned fill value</th>
                    <th className="px-4 py-2.5">Encoder</th>
                    <th className="px-4 py-2.5">Encoded output column(s)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-lab-border/70 font-mono text-[11px]">
                  {data.transformations.map((t) => (
                    <tr key={t.source_column} className="hover:bg-lab-elevated/35">
                      <td className="px-4 py-2 font-semibold text-lab-text">{t.source_column}</td>
                      <td className="px-4 py-2 text-lab-muted">{t.imputer_strategy}</td>
                      <td className="px-4 py-2 text-lab-cyan tabular-nums">
                        {String(t.learned_fill_value ?? "—")}
                      </td>
                      <td className="px-4 py-2 text-lab-muted">{t.encoder}</td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          {t.output_columns.map((out) => (
                            <StatusBadge
                              key={out}
                              tone={t.kind === "categorical" ? "violet" : "slate"}
                            >
                              {formatVisibleWhitespace(out)}
                            </StatusBadge>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === "matrix" && (
          <section className="overflow-hidden rounded-lg border border-lab-border bg-lab-surface">
            <div className="flex items-center justify-between border-b border-lab-border bg-lab-elevated/40 px-4 py-2.5">
              <span className="text-xs font-medium text-lab-text">
                Original features vs. encoded matrix (training sample)
              </span>
              <span className="font-mono text-[10px] text-lab-dim">
                Showing {data.preview_rows.length} rows
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-lab-border bg-[#0b101b] font-mono text-[10px] text-lab-muted">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Original location</th>
                    <th className="px-3 py-2">Original area_sqm</th>
                    {data.encoded_feature_names.map((col) => (
                      <th key={col} className="whitespace-nowrap px-2.5 py-2 text-lab-cyan">
                        {formatVisibleWhitespace(col)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-lab-border/70 font-mono text-[11px] tabular-nums">
                  {data.preview_rows.map((row) => (
                    <tr key={row.row_index} className="hover:bg-lab-elevated/35">
                      <td className="px-3 py-2 text-lab-dim">{row.row_index}</td>
                      <td className="px-3 py-2 text-lab-amber">
                        {String(row.original.location ?? "NULL")}
                      </td>
                      <td className="px-3 py-2 text-lab-text">
                        {String(row.original.area_sqm ?? "NULL")}
                      </td>
                      {data.encoded_feature_names.map((col) => (
                        <td
                          key={col}
                          className={`px-2.5 py-2 ${
                            col.startsWith("location_") && row.encoded[col] === 1
                              ? "font-semibold text-lab-emerald"
                              : "text-lab-muted"
                          }`}
                        >
                          {row.encoded[col]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
