import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { BarChart3, CheckCircle2, Maximize2, Sliders, X } from "lucide-react";
import { completeEdaPhase, fetchEdaOverview } from "../../../api/cleaningEda";
import type { EdaOverviewResponse } from "../../../types/cleaningEda";
import type { ExperimentSession } from "../../../types/experiment";
import { ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { useChartTheme } from "../../../utils/chartTheme";
import { AnalysisBuilderPanel } from "./AnalysisBuilderPanel";

interface EdaPhaseProps {
  session: ExperimentSession;
  onNavigateNext?: () => void;
  onFixColumnInCleaning?: (colName: string) => void;
}

type EdaTab = "plots" | "builder";
type PlotId =
  | "price_hist"
  | "area_hist"
  | "bedrooms"
  | "scatter"
  | "correlation"
  | "location"
  | "boxplots";

const PLOT_META: { id: PlotId; title: string; subtitle: string }[] = [
  { id: "price_hist", title: "Price distribution", subtitle: "Target histogram" },
  { id: "area_hist", title: "Floor area distribution", subtitle: "area_sqm histogram" },
  { id: "bedrooms", title: "Bedroom frequency", subtitle: "Count & average price per tier" },
  { id: "scatter", title: "Area vs. price scatter", subtitle: "Bivariate linear trend" },
  { id: "correlation", title: "Correlation heatmap", subtitle: "Pearson r (-1 to +1)" },
  { id: "location", title: "Price by location", subtitle: "Median vs. mean sorted" },
  { id: "boxplots", title: "Numerical box plots", subtitle: "Whiskers, IQR & median" },
];

function corrCellColor(r: number): string {
  const abs = Math.min(1, Math.abs(r));
  if (r >= 0) {
    return `rgba(29, 78, 137, ${(0.12 + abs * 0.42).toFixed(2)})`;
  }
  return `rgba(168, 44, 58, ${(0.12 + abs * 0.42).toFixed(2)})`;
}

function EdaPlotRenderer({
  eda,
  plotId,
  expanded = false,
  onFixColumn,
}: {
  eda: EdaOverviewResponse;
  plotId: PlotId;
  expanded?: boolean;
  onFixColumn?: (colName: string) => void;
}) {
  const chartTheme = useChartTheme();
  const heightClass = expanded ? "h-[60vh] min-h-[380px]" : "h-52";

  if (plotId === "price_hist") {
    return (
      <div className={`${heightClass} w-full`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={eda.price_histogram} margin={{ top: 8, right: 12, left: -10, bottom: 28 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
            <XAxis
              dataKey="bin_label"
              angle={-26}
              textAnchor="end"
              height={50}
              interval={0}
              tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 9, fontFamily: "JetBrains Mono" }}
            />
            <YAxis tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 10, fontFamily: "JetBrains Mono" }} />
            <Tooltip contentStyle={chartTheme.tooltipStyle} cursor={chartTheme.barCursor} />
            <Bar dataKey="count" fill="#818cf8" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (plotId === "area_hist") {
    return (
      <div className={`${heightClass} w-full`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={eda.area_histogram} margin={{ top: 8, right: 12, left: -10, bottom: 28 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
            <XAxis
              dataKey="bin_label"
              angle={-26}
              textAnchor="end"
              height={50}
              interval={0}
              tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 9, fontFamily: "JetBrains Mono" }}
            />
            <YAxis tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 10, fontFamily: "JetBrains Mono" }} />
            <Tooltip contentStyle={chartTheme.tooltipStyle} cursor={chartTheme.barCursor} />
            <Bar dataKey="count" fill="#22d3ee" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (plotId === "bedrooms") {
    return (
      <div className={`${heightClass} w-full`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={eda.bedroom_frequency} margin={{ top: 8, right: 14, left: -10, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
            <XAxis
              dataKey="bedrooms"
              tick={{ fill: "#cbd5e1", fontSize: expanded ? 12 : 10, fontFamily: "JetBrains Mono" }}
            />
            <YAxis tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 10, fontFamily: "JetBrains Mono" }} />
            <Tooltip
              contentStyle={chartTheme.tooltipStyle}
              cursor={chartTheme.barCursor}
              formatter={(
                value: number,
                _name: string,
                props: { payload?: { avg_price: number } },
              ) => [
                `${value} homes (avg $${(props.payload?.avg_price ?? 0).toLocaleString()})`,
                "Count",
              ]}
            />
            <Bar dataKey="count" fill="#34d399" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (plotId === "scatter") {
    return (
      <div className={`${heightClass} w-full`}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 18, bottom: 12, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
            <XAxis
              type="number"
              dataKey="x"
              name="Area (sqm)"
              tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 10, fontFamily: "JetBrains Mono" }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name="Price ($)"
              tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
              tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 10, fontFamily: "JetBrains Mono" }}
            />
            <Tooltip
              contentStyle={chartTheme.tooltipStyle}
              cursor={{ strokeDasharray: "3 3", stroke: "#475569" }}
              formatter={(value: number, name: string) =>
                name === "Price ($)"
                  ? [`$${value.toLocaleString()}`, name]
                  : [`${value} sqm`, name]
              }
            />
            <Scatter data={eda.area_vs_price_scatter} fill="#22d3ee" fillOpacity={0.68} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (plotId === "correlation") {
    return (
      <div className="overflow-x-auto">
        <table className={`w-full border-collapse font-mono ${expanded ? "text-xs" : "text-[10px]"}`}>
          <thead>
            <tr>
              <th className="p-2 text-left text-lab-dim" />
              {eda.correlation_matrix.columns.map((col) => (
                <th key={col} className="p-2 text-center font-medium text-lab-muted">
                  {col.replace("distance_to_city_centre", "dist_km").replace("property_age", "age")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {eda.correlation_matrix.columns.map((rowCol, i) => (
              <tr key={rowCol}>
                <td className="whitespace-nowrap p-2 font-medium text-lab-muted">
                  {rowCol.replace("distance_to_city_centre", "dist_km").replace("property_age", "age")}
                </td>
                {eda.correlation_matrix.matrix[i].map((val, j) => (
                  <td
                    key={`${rowCol}-${j}`}
                    style={{ backgroundColor: corrCellColor(val) }}
                    className={`rounded-sm border border-lab-bg text-center font-semibold text-lab-text tabular-nums ${
                      expanded ? "p-4 text-sm" : "p-2"
                    }`}
                    title={`${rowCol} vs ${eda.correlation_matrix.columns[j]}: r = ${val}`}
                  >
                    {val.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (plotId === "location") {
    return (
      <div className={`${expanded ? "h-[60vh] min-h-[380px]" : "h-56"} w-full`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={eda.price_by_location} margin={{ top: 8, right: 14, left: 6, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
            <XAxis
              dataKey="location"
              angle={-16}
              textAnchor="end"
              height={42}
              interval={0}
              tick={{ fill: "#cbd5e1", fontSize: expanded ? 12 : 10, fontFamily: "JetBrains Mono" }}
            />
            <YAxis
              tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
              tick={{ fill: "#a9b8ce", fontSize: expanded ? 11 : 10, fontFamily: "JetBrains Mono" }}
            />
            <Tooltip
              contentStyle={chartTheme.tooltipStyle}
              cursor={chartTheme.barCursor}
              formatter={(value: number, name: string) => [`$${value.toLocaleString()}`, name]}
            />
            <Bar dataKey="median_price" name="Median price" fill="#22d3ee" radius={[6, 6, 0, 0]} />
            <Bar dataKey="mean_price" name="Mean price" fill="#818cf8" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // boxplots
  return (
    <div className={`grid grid-cols-1 gap-3 ${expanded ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}>
      {eda.numerical_box_plots.map((bp) => {
        const span = bp.max - bp.min || 1;
        const pos = (v: number) => ((v - bp.min) / span) * 100;
        return (
          <div key={bp.column} className="rounded-xl bg-lab-bg/75 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-lab-text">{bp.column}</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-lab-amber tabular-nums">
                  {bp.outlier_count} IQR outliers
                </span>
                {bp.outlier_count > 0 && onFixColumn && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFixColumn(bp.column);
                    }}
                    className="rounded-full border border-lab-cyan/40 bg-lab-cyan/10 px-2 py-0.5 font-mono text-[10px] text-lab-cyan transition-colors hover:bg-lab-cyan/20"
                  >
                    Fix in Phase 2 →
                  </button>
                )}
              </div>
            </div>

            <svg viewBox="0 0 100 22" className="mt-2.5 h-8 w-full overflow-visible">
              <line x1={0} y1={11} x2={100} y2={11} stroke={chartTheme.gridStroke} strokeWidth={1} />
              <line
                x1={pos(bp.whisker_low)}
                y1={11}
                x2={pos(bp.whisker_high)}
                y2={11}
                stroke="#8494ad"
                strokeWidth={1.6}
              />
              <line
                x1={pos(bp.whisker_low)}
                y1={6}
                x2={pos(bp.whisker_low)}
                y2={16}
                stroke="#a9b8ce"
                strokeWidth={1.5}
              />
              <line
                x1={pos(bp.whisker_high)}
                y1={6}
                x2={pos(bp.whisker_high)}
                y2={16}
                stroke="#a9b8ce"
                strokeWidth={1.5}
              />
              <rect
                x={pos(bp.q25)}
                y={4}
                width={Math.max(1.5, pos(bp.q75) - pos(bp.q25))}
                height={14}
                rx={2.5}
                fill="rgba(34, 211, 238, 0.22)"
                stroke="#22d3ee"
                strokeWidth={1.2}
              />
              <line
                x1={pos(bp.median)}
                y1={3.5}
                x2={pos(bp.median)}
                y2={18.5}
                stroke="#818cf8"
                strokeWidth={2.2}
              />
            </svg>

            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-lab-muted tabular-nums">
              <span>Min {bp.min.toLocaleString()}</span>
              <span className="text-lab-cyan">Med {bp.median.toLocaleString()}</span>
              <span>Max {bp.max.toLocaleString()}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EdaPhase({
  session,
  onNavigateNext,
  onFixColumnInCleaning,
}: EdaPhaseProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<EdaTab>("plots");
  const [expandedPlot, setExpandedPlot] = useState<PlotId | null>(null);

  const {
    data: eda,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["eda-overview", session.session_id],
    queryFn: () => fetchEdaOverview(session.session_id),
  });

  const completeMutation = useMutation({
    mutationFn: () => completeEdaPhase(session.session_id),
    onSuccess: (updatedSession) => {
      queryClient.setQueryData(["session", session.session_id], updatedSession);
    },
  });

  // Close Full-View modal on Escape key
  useEffect(() => {
    if (!expandedPlot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpandedPlot(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expandedPlot]);

  const phaseState = session.phases.find((p) => p.id === "eda");
  const isCompleted = phaseState?.status === "completed";

  if (isLoading) {
    return <LoadingState label="Computing EDA distributions, correlations, and box plots..." />;
  }

  if (isError || !eda) {
    return (
      <ErrorState
        title="Unable to compute Exploratory Data Analysis"
        message={error instanceof Error ? error.message : "Backend EDA request failed"}
        onRetry={() => refetch()}
      />
    );
  }

  const allColumns = [
    ...eda.correlation_matrix.columns,
    ...(eda.price_by_location.length > 0 ? ["location"] : []),
  ];

  const expandedMeta = PLOT_META.find((p) => p.id === expandedPlot);

  const renderCard = (plotId: PlotId, colSpanClass = "", extraBadge?: React.ReactNode) => {
    const meta = PLOT_META.find((p) => p.id === plotId)!;
    return (
      <section
        key={plotId}
        className={`group rounded-2xl border border-lab-border bg-lab-surface p-4 transition-colors hover:border-lab-borderStrong ${colSpanClass}`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpandedPlot(plotId)}
            className="text-left"
            title={`Open ${meta.title} in full view`}
          >
            <h3 className="text-xs font-semibold text-lab-text group-hover:text-lab-cyan">
              {meta.title}
            </h3>
            <span className="font-mono text-[10px] text-lab-dim">{meta.subtitle}</span>
          </button>

          <div className="flex items-center gap-2">
            {extraBadge}
            <button
              type="button"
              onClick={() => setExpandedPlot(plotId)}
              className="inline-flex items-center gap-1 rounded-full border border-lab-borderStrong bg-lab-elevated px-2.5 py-1 font-mono text-[10px] text-lab-muted transition-colors hover:border-lab-cyan/60 hover:text-lab-cyan"
              title={`Open ${meta.title} in full view`}
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Full view</span>
            </button>
          </div>
        </div>

        <div
          onClick={() => setExpandedPlot(plotId)}
          className="cursor-zoom-in"
          title="Click to expand plot"
        >
          <EdaPlotRenderer eda={eda} plotId={plotId} onFixColumn={onFixColumnInCleaning} />
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-lab-text">
              Exploratory Data Analysis
            </h2>
            <span className="font-mono text-[11px] text-lab-muted">
              {eda.dataset_stage} · {eda.row_count} rows
            </span>
          </div>
          <p className="mt-0.5 text-xs text-lab-dim">
            Click any plot or its Full view button to inspect it full screen, or switch to the
            Analysis Builder.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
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
                : "Complete Phase 3"}
          </button>

          {isCompleted && onNavigateNext && (
            <button
              type="button"
              onClick={onNavigateNext}
              className="rounded-full border border-lab-cyan/40 bg-lab-cyan/10 px-3.5 py-1.5 text-xs font-semibold text-lab-cyan hover:bg-lab-cyan/20"
            >
              Proceed to Splitting →
            </button>
          )}
        </div>
      </div>

      {/* View Switcher + Quick Full-View Plot Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-lab-border bg-lab-surface p-1">
          <button
            type="button"
            onClick={() => setActiveTab("plots")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
              activeTab === "plots"
                ? "bg-lab-elevated text-lab-cyan"
                : "text-lab-muted hover:text-lab-text"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Overview Plots
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("builder")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
              activeTab === "builder"
                ? "bg-lab-elevated text-lab-cyan"
                : "text-lab-muted hover:text-lab-text"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Analysis Builder
          </button>
        </div>

        {activeTab === "plots" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {PLOT_META.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setExpandedPlot(p.id)}
                className="rounded-full border border-lab-border bg-lab-surface px-2.5 py-1 font-mono text-[10px] text-lab-muted transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan"
              >
                {p.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Tab Content */}
      <div key={activeTab} className="animate-phase-in">
        {activeTab === "plots" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {renderCard("price_hist")}
              {renderCard("area_hist")}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {renderCard("bedrooms", "xl:col-span-5")}
              {renderCard(
                "scatter",
                "xl:col-span-7",
                <StatusBadge tone="cyan">r = {eda.area_price_correlation.toFixed(3)}</StatusBadge>,
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {renderCard("correlation", "xl:col-span-6")}
              {renderCard("location", "xl:col-span-6")}
            </div>

            {renderCard("boxplots")}
          </div>
        ) : (
          <AnalysisBuilderPanel sessionId={session.session_id} availableColumns={allColumns} />
        )}
      </div>

      {/* Full-View Plot Modal (Lightbox) */}
      {expandedPlot && expandedMeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm sm:p-6"
          onClick={() => setExpandedPlot(null)}
          role="dialog"
          aria-modal="true"
          aria-label={expandedMeta.title}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-lab-borderStrong bg-lab-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-semibold text-lab-text">{expandedMeta.title}</h3>
                  <span className="font-mono text-[11px] text-lab-dim">
                    · {expandedMeta.subtitle}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setExpandedPlot(null)}
                className="inline-flex items-center gap-1 rounded-full border border-lab-borderStrong bg-lab-elevated px-3 py-1 text-xs text-lab-muted hover:text-lab-text"
              >
                <X className="h-3.5 w-3.5" />
                Close (Esc)
              </button>
            </div>

            {/* Quick Plot Switcher Strip inside Modal */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-lab-border bg-lab-bg/50 px-5 py-2.5">
              {PLOT_META.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setExpandedPlot(p.id)}
                  className={`rounded-full px-3 py-1 font-mono text-[11px] transition-colors ${
                    expandedPlot === p.id
                      ? "bg-lab-cyan text-lab-bg font-semibold"
                      : "border border-lab-border bg-lab-surface text-lab-muted hover:text-lab-text"
                  }`}
                >
                  {p.title}
                </button>
              ))}
            </div>

            {/* Expanded Full-View Chart Body */}
            <div className="flex-1 overflow-y-auto p-6">
              <EdaPlotRenderer
                eda={eda}
                plotId={expandedPlot}
                expanded
                onFixColumn={(col) => {
                  setExpandedPlot(null);
                  onFixColumnInCleaning?.(col);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
