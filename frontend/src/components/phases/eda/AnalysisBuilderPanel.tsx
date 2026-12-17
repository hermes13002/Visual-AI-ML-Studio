import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Play, Sliders } from "lucide-react";
import { runAnalysisBuilder } from "../../../api/cleaningEda";
import type {
  AnalysisBuilderResponse,
  AnalysisType,
  ChartType,
} from "../../../types/cleaningEda";
import { ErrorState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";

interface AnalysisBuilderPanelProps {
  sessionId: string;
  availableColumns: string[];
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "6px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

export function AnalysisBuilderPanel({
  sessionId,
  availableColumns,
}: AnalysisBuilderPanelProps) {
  const [column, setColumn] = useState<string>(availableColumns[0] ?? "area_sqm");
  const [analysisType, setAnalysisType] = useState<AnalysisType>("correlation");
  const [secondColumn, setSecondColumn] = useState<string>("price");
  const [chartType, setChartType] = useState<ChartType>("scatter");
  const [result, setResult] = useState<AnalysisBuilderResponse | null>(null);

  const needsSecond =
    analysisType === "bivariate" ||
    analysisType === "correlation" ||
    chartType === "scatter";

  const mutation = useMutation({
    mutationFn: () =>
      runAnalysisBuilder(sessionId, {
        column,
        analysis_type: analysisType,
        second_column: needsSecond || (chartType === "bar" && secondColumn) ? secondColumn : null,
        chart_type: chartType,
      }),
    onSuccess: (data) => setResult(data),
  });

  return (
    <section className="rounded-lg border border-lab-border bg-lab-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lab-border pb-3">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-lab-violet" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
            Interactive Analysis Builder
          </h3>
        </div>
        <span className="font-mono text-[11px] text-lab-dim">
          Live backend statistics &amp; custom chart queries
        </span>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block font-mono text-[10px] uppercase text-lab-dim">
            Primary Column
          </label>
          <select
            value={column}
            onChange={(e) => setColumn(e.target.value)}
            className="mt-1 w-full rounded-md border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
          >
            {availableColumns.map((col) => (
              <option key={col} value={col}>
                {col}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-mono text-[10px] uppercase text-lab-dim">
            Analysis Type
          </label>
          <select
            value={analysisType}
            onChange={(e) => setAnalysisType(e.target.value as AnalysisType)}
            className="mt-1 w-full rounded-md border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
          >
            <option value="summary_stats">Summary Statistics</option>
            <option value="distribution">Distribution Profile</option>
            <option value="bivariate">Bivariate Comparison</option>
            <option value="correlation">Correlation Analysis</option>
          </select>
        </div>

        <div>
          <label className="block font-mono text-[10px] uppercase text-lab-dim">
            Second Column {needsSecond ? "(Required)" : "(Optional)"}
          </label>
          <select
            value={secondColumn}
            onChange={(e) => setSecondColumn(e.target.value)}
            className="mt-1 w-full rounded-md border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
          >
            {!needsSecond && <option value="">None</option>}
            {availableColumns.map((col) => (
              <option key={col} value={col}>
                {col}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-mono text-[10px] uppercase text-lab-dim">
            Chart Type
          </label>
          <select
            value={chartType}
            onChange={(e) => setChartType(e.target.value as ChartType)}
            className="mt-1 w-full rounded-md border border-lab-borderStrong bg-lab-bg px-2.5 py-1.5 font-mono text-xs text-lab-text"
          >
            <option value="histogram">Histogram</option>
            <option value="bar">Bar Chart</option>
            <option value="scatter">Scatter Plot</option>
            <option value="none">Stats Only</option>
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-lab-violet px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {mutation.isPending ? "Computing..." : "Run Analysis"}
          </button>
        </div>
      </div>

      {mutation.isError && (
        <div className="mt-4">
          <ErrorState
            title="Analysis configuration error"
            message={
              mutation.error instanceof Error
                ? mutation.error.message
                : "Could not execute analysis"
            }
          />
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="mt-5 space-y-4 border-t border-lab-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-lab-text">{result.summary_note}</p>
            {result.correlation && (
              <StatusBadge tone="cyan">
                Pearson r = {result.correlation.pearson_r.toFixed(3)} · R² ={" "}
                {result.correlation.r_squared.toFixed(3)}
              </StatusBadge>
            )}
          </div>

          {/* Primary Descriptive Statistics */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
            {result.primary_stats.kind === "numeric"
              ? [
                  ["Mean", result.primary_stats.mean],
                  ["Median", result.primary_stats.median],
                  ["Mode", result.primary_stats.mode],
                  ["Variance", result.primary_stats.variance],
                  ["Std Dev", result.primary_stats.std],
                  ["Min", result.primary_stats.min],
                  ["Max", result.primary_stats.max],
                  ["Q25", result.primary_stats.q25],
                  ["Q75", result.primary_stats.q75],
                  ["IQR", result.primary_stats.iqr],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded border border-lab-border bg-lab-bg/70 px-3 py-2 font-mono text-[11px]"
                  >
                    <div className="text-[9px] uppercase text-lab-dim">
                      {result.primary_stats.column} · {label}
                    </div>
                    <div className="mt-0.5 font-semibold text-lab-text tabular-nums">
                      {typeof val === "number" ? val.toLocaleString() : String(val ?? "—")}
                    </div>
                  </div>
                ))
              : [
                  ["Count", result.primary_stats.count],
                  ["Missing", result.primary_stats.missing],
                  ["Unique", result.primary_stats.unique],
                  ["Mode", result.primary_stats.mode],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded border border-lab-border bg-lab-bg/70 px-3 py-2 font-mono text-[11px]"
                  >
                    <div className="text-[9px] uppercase text-lab-dim">
                      {result.primary_stats.column} · {label}
                    </div>
                    <div className="mt-0.5 font-semibold text-lab-text tabular-nums">
                      {String(val ?? "—")}
                    </div>
                  </div>
                ))}
          </div>

          {/* Correlation Details */}
          {result.correlation && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ["Pearson r", result.correlation.pearson_r],
                ["R² (Explained Var)", result.correlation.r_squared],
                ["Spearman ρ", result.correlation.spearman_rho],
                ["Covariance", result.correlation.covariance],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="rounded border border-lab-violet/30 bg-lab-violet/5 px-3 py-2 font-mono text-[11px]"
                >
                  <div className="text-[9px] uppercase text-lab-violet">{label}</div>
                  <div className="mt-0.5 font-semibold text-lab-text tabular-nums">
                    {Number(val).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Chart Output */}
          {result.histogram && result.histogram.length > 0 && (
            <div className="h-56 w-full rounded-md border border-lab-border bg-lab-bg/50 p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={result.histogram} margin={{ top: 6, right: 12, left: -12, bottom: 26 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                  <XAxis
                    dataKey="bin_label"
                    angle={-25}
                    textAnchor="end"
                    height={46}
                    interval={0}
                    tick={{ fill: "#94a3b8", fontSize: 9, fontFamily: "JetBrains Mono" }}
                  />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                  <Bar dataKey="count" fill="#22d3ee" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.bar_data && result.bar_data.length > 0 && (
            <div className="h-56 w-full rounded-md border border-lab-border bg-lab-bg/50 p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={result.bar_data} margin={{ top: 6, right: 12, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={BAR_CURSOR} />
                  <Bar dataKey="value" fill="#818cf8" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.scatter_data && result.scatter_data.length > 0 && (
            <div className="h-60 w-full rounded-md border border-lab-border bg-lab-bg/50 p-3">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 16, bottom: 16, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" />
                  <XAxis
                    type="number"
                    dataKey="x"
                    name={result.column}
                    tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  />
                  <YAxis
                    type="number"
                    dataKey="y"
                    name={result.second_column ?? "y"}
                    tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ strokeDasharray: "3 3", stroke: "#64748b" }}
                  />
                  <Scatter
                    name={`${result.column} vs ${result.second_column}`}
                    data={result.scatter_data}
                    fill="#22d3ee"
                    fillOpacity={0.65}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

