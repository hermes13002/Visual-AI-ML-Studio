import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CheckCircle2, SearchCode, Table2 } from "lucide-react";
import {
  completeDataUnderstandingPhase,
  fetchDatasetProfile,
} from "../../../api/experiments";
import type { ExperimentSession } from "../../../types/experiment";
import { ErrorState, LoadingState } from "../../ui/StateFeedback";
import { ColumnInspectorPanel } from "./ColumnInspectorPanel";
import { DatasetSummaryCards } from "./DatasetSummaryCards";
import { InteractiveDataTable } from "./InteractiveDataTable";
import { ProfilingChartsPanel } from "./ProfilingChartsPanel";

interface DataUnderstandingPhaseProps {
  session: ExperimentSession;
  onNavigateNext?: () => void;
}

type Phase1Tab = "grid" | "charts" | "inspector";

export function DataUnderstandingPhase({ session, onNavigateNext }: DataUnderstandingPhaseProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Phase1Tab>("grid");
  const [selectedColumn, setSelectedColumn] = useState<string>("price");

  const {
    data: profile,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["dataset-profile", session.session_id],
    queryFn: () => fetchDatasetProfile(session.session_id),
  });

  const completeMutation = useMutation({
    mutationFn: () => completeDataUnderstandingPhase(session.session_id),
    onSuccess: (updatedSession) => {
      queryClient.setQueryData(["session", session.session_id], updatedSession);
    },
  });

  const phaseState = session.phases.find((p) => p.id === "data_understanding");
  const isCompleted = phaseState?.status === "completed";

  const handleInspectColumn = (colName: string) => {
    setSelectedColumn(colName);
    setActiveTab("inspector");
  };

  if (isLoading) {
    return <LoadingState label="Computing backend dataset profile and distributions..." />;
  }

  if (isError || !profile) {
    return (
      <ErrorState
        title="Failed to compute dataset profile"
        message={error instanceof Error ? error.message : "Backend profiling request failed"}
        onRetry={() => refetch()}
      />
    );
  }

  const tabs: { id: Phase1Tab; label: string; icon: typeof Table2 }[] = [
    { id: "grid", label: "Data Grid", icon: Table2 },
    { id: "charts", label: "Profiling Charts", icon: BarChart3 },
    { id: "inspector", label: `Column Inspector (${selectedColumn})`, icon: SearchCode },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Workbench Header + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-lab-text">
              Data Understanding
            </h2>
            <span className="font-mono text-[11px] text-lab-muted">
              {profile.total_rows} rows × {profile.total_columns} cols
            </span>
          </div>
          <p className="mt-0.5 text-xs text-lab-dim">
            Click any column sparkline in the grid to inspect its full profile, or switch to
            Profiling Charts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              isCompleted
                ? "border border-lab-emerald/40 bg-lab-emerald/10 text-lab-emerald hover:bg-lab-emerald/20"
                : "bg-lab-cyan text-lab-bg hover:bg-cyan-300"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {completeMutation.isPending
              ? "Saving..."
              : isCompleted
                ? "Verified"
                : "Mark Phase 1 Complete"}
          </button>

          {isCompleted && onNavigateNext && (
            <button
              type="button"
              onClick={onNavigateNext}
              className="rounded-lg border border-lab-cyan/40 bg-lab-cyan/10 px-3 py-1.5 text-xs font-semibold text-lab-cyan hover:bg-lab-cyan/20"
            >
              Proceed to Data Cleaning →
            </button>
          )}
        </div>
      </div>

      {/* On-Demand View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-lab-border bg-lab-surface p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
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

        <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-lab-muted">
          <span>
            Missing:{" "}
            <strong className={profile.missing_cells > 0 ? "text-lab-amber" : "text-lab-emerald"}>
              {profile.missing_cells}
            </strong>
          </span>
          <span className="text-lab-borderStrong">·</span>
          <span>
            Duplicates:{" "}
            <strong className={profile.duplicate_rows > 0 ? "text-lab-rose" : "text-lab-emerald"}>
              {profile.duplicate_rows}
            </strong>
          </span>
          <span className="text-lab-borderStrong">·</span>
          <span>
            Anomalies:{" "}
            <strong className={profile.anomaly_rows > 0 ? "text-lab-amber" : "text-lab-emerald"}>
              {profile.anomaly_rows}
            </strong>
          </span>
        </div>
      </div>

      {/* Active Tab Content — Focused Single-Viewport Experience */}
      <div key={activeTab} className="animate-phase-in">
        {activeTab === "grid" && (
          <InteractiveDataTable
            sessionId={session.session_id}
            columnProfiles={profile.columns}
            onInspectColumn={handleInspectColumn}
          />
        )}

        {activeTab === "charts" && (
          <div className="space-y-4">
            <DatasetSummaryCards profile={profile} />
            <ProfilingChartsPanel profile={profile} onSelectColumn={handleInspectColumn} />
          </div>
        )}

        {activeTab === "inspector" && (
          <ColumnInspectorPanel
            columns={profile.columns}
            selectedColumnName={selectedColumn}
            onSelectColumn={setSelectedColumn}
          />
        )}
      </div>
    </div>
  );
}
