import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  Scissors,
  Table2,
  Undo2,
} from "lucide-react";
import {
  applyCleaningOperationApi,
  completeDataCleaningPhase,
  fetchCleaningState,
  fetchOutlierInspection,
  undoCleaningOperationApi,
} from "../../../api/cleaningEda";
import { useStudioStore } from "../../../store/useStudioStore";
import type { CleaningOperationRequest } from "../../../types/cleaningEda";
import type { ExperimentSession } from "../../../types/experiment";
import { EmptyState, ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";
import { InteractiveDataTable } from "../data-understanding/InteractiveDataTable";

interface DataCleaningPhaseProps {
  session: ExperimentSession;
  onNavigateToEda: () => void;
}

type Phase2Tab = "grid" | "outliers" | "log";
type OpGroup = "missing" | "hygiene" | "outliers";

export function DataCleaningPhase({ session, onNavigateToEda }: DataCleaningPhaseProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Phase2Tab>("grid");
  const [openGroups, setOpenGroups] = useState<Record<OpGroup, boolean>>({
    missing: true,
    hygiene: true,
    outliers: true,
  });

  const [missingCol, setMissingCol] = useState<string>("");
  const [outlierCol, setOutlierCol] = useState<string>("price");
  const [iqrMultiplier, setIqrMultiplier] = useState<number>(1.5);

  const { cleaningFocusColumn, setCleaningFocusColumn } = useStudioStore();

  useEffect(() => {
    if (cleaningFocusColumn) {
      setOutlierCol(cleaningFocusColumn);
      setActiveTab("outliers");
      setCleaningFocusColumn(null);
    }
  }, [cleaningFocusColumn, setCleaningFocusColumn]);

  const toggleGroup = (g: OpGroup) =>
    setOpenGroups((prev) => ({ ...prev, [g]: !prev[g] }));

  const {
    data: cleaningState,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["cleaning-state", session.session_id],
    queryFn: () => fetchCleaningState(session.session_id),
  });

  const inspectColName = outlierCol || "price";
  const { data: outlierReport, isFetching: loadingOutliers } = useQuery({
    queryKey: ["outlier-inspection", session.session_id, inspectColName, iqrMultiplier],
    queryFn: () => fetchOutlierInspection(session.session_id, inspectColName, iqrMultiplier),
    enabled: Boolean(cleaningState),
  });

  const syncAfterMutation = (updated: { session: ExperimentSession }) => {
    queryClient.setQueryData(["session", session.session_id], updated.session);
    queryClient.invalidateQueries({ queryKey: ["cleaning-state", session.session_id] });
    queryClient.invalidateQueries({ queryKey: ["outlier-inspection", session.session_id] });
    queryClient.invalidateQueries({ queryKey: ["dataset-profile", session.session_id] });
    queryClient.invalidateQueries({ queryKey: ["dataset-preview", session.session_id] });
    queryClient.invalidateQueries({ queryKey: ["eda-overview", session.session_id] });
  };

  const applyMutation = useMutation({
    mutationFn: (payload: CleaningOperationRequest) =>
      applyCleaningOperationApi(session.session_id, payload),
    onSuccess: (res) => {
      queryClient.setQueryData(["cleaning-state", session.session_id], res);
      syncAfterMutation(res);
    },
  });

  const undoMutation = useMutation({
    mutationFn: () => undoCleaningOperationApi(session.session_id),
    onSuccess: (res) => {
      queryClient.setQueryData(["cleaning-state", session.session_id], res);
      syncAfterMutation(res);
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeDataCleaningPhase(session.session_id),
    onSuccess: (updatedSession) => {
      queryClient.setQueryData(["session", session.session_id], updatedSession);
      queryClient.invalidateQueries({ queryKey: ["eda-overview", session.session_id] });
    },
  });

  const phaseState = session.phases.find((p) => p.id === "data_cleaning");
  const isCompleted = phaseState?.status === "completed";

  if (isLoading) {
    return <LoadingState label="Loading working dataset and cleaning operations..." />;
  }

  if (isError || !cleaningState) {
    return (
      <ErrorState
        title="Unable to load Data Cleaning workspace"
        message={error instanceof Error ? error.message : "Backend request failed"}
        onRetry={() => refetch()}
      />
    );
  }

  const { profile, history, can_undo: canUndo } = cleaningState;
  const numericCols = profile.columns.filter((c) => c.inferred_kind === "numeric");
  const isBusy = applyMutation.isPending || undoMutation.isPending;
  const selectedMissingIsNumeric =
    !missingCol ||
    profile.columns.find((c) => c.name === missingCol)?.inferred_kind === "numeric";

  const handleInspectColumnFromGrid = (colName: string) => {
    const col = profile.columns.find((c) => c.name === colName);
    if (!col) return;
    setMissingCol(colName);
    if (col.inferred_kind === "numeric") {
      setOutlierCol(colName);
    }
  };

  const tabs: { id: Phase2Tab; label: string; icon: typeof Table2 }[] = [
    { id: "grid", label: "Live Data Grid", icon: Table2 },
    {
      id: "outliers",
      label: `Outlier Inspector (${outlierReport?.outlier_count ?? 0})`,
      icon: Scissors,
    },
    { id: "log", label: `Cleaning Log (${history.length})`, icon: History },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-lab-text">Data Cleaning</h2>
            <span className="font-mono text-[11px] text-lab-muted tabular-nums">
              {profile.dataset_stage} · {profile.total_rows}×{profile.total_columns}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-lab-dim">
            Apply operations from the left rail and watch the working dataset update in place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUndo || isBusy}
            onClick={() => undoMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-lab-borderStrong bg-lab-elevated px-3 py-1.5 text-xs font-medium text-lab-text transition-colors hover:border-lab-amber/60 hover:text-lab-amber disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo last
          </button>

          <button
            type="button"
            disabled={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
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
                : "Complete Phase 2"}
          </button>

          {isCompleted && (
            <button
              type="button"
              onClick={onNavigateToEda}
              className="rounded-lg border border-lab-cyan/40 bg-lab-cyan/10 px-3 py-1.5 text-xs font-semibold text-lab-cyan hover:bg-lab-cyan/20"
            >
              Proceed to EDA →
            </button>
          )}
        </div>
      </div>

      {(applyMutation.isError || undoMutation.isError) && (
        <ErrorState
          title="Cleaning operation failed"
          message={
            (applyMutation.error ?? undoMutation.error) instanceof Error
              ? (applyMutation.error ?? undoMutation.error)!.message
              : "Unexpected backend error"
          }
        />
      )}

      {/* Data Wrangler Split: Left Operations & Steps Rail + Right Live Grid / Tabs */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left Rail: Operations + Cleaning Steps (VS Code Data Wrangler style) */}
        <aside className="flex flex-col overflow-hidden rounded-lg border border-lab-border bg-lab-surface xl:col-span-3">
          <div className="border-b border-lab-border bg-lab-elevated/40 px-3 py-2 text-[11px] font-semibold text-lab-text">
            Operations
          </div>

          <div className="divide-y divide-lab-border text-xs">
            {/* Group 1: Hygiene & Standardisation */}
            <div>
              <button
                type="button"
                onClick={() => toggleGroup("hygiene")}
                className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-lab-text hover:bg-lab-elevated/40"
              >
                <span className="inline-flex items-center gap-1.5">
                  {openGroups.hygiene ? (
                    <ChevronDown className="h-3.5 w-3.5 text-lab-dim" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-lab-dim" />
                  )}
                  Hygiene &amp; labels
                </span>
                <span className="font-mono text-[10px] text-lab-amber tabular-nums">
                  {profile.duplicate_rows + profile.inconsistent_label_rows + profile.anomaly_rows}
                </span>
              </button>

              {openGroups.hygiene && (
                <div className="space-y-1.5 px-3 pb-3 pt-1">
                  <button
                    type="button"
                    disabled={isBusy || profile.anomaly_rows === 0}
                    onClick={() => applyMutation.mutate({ operation: "remove_domain_anomalies" })}
                    className="flex w-full items-center justify-between rounded-md border border-lab-border bg-lab-bg/70 px-2.5 py-1.5 text-left text-[11px] text-lab-text transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan disabled:cursor-not-allowed disabled:opacity-40"
                    title="Remove strictly impossible values (negative area/age, extreme distance/price) while keeping valid rural homes"
                  >
                    <span>Remove domain anomalies</span>
                    <span className="font-mono text-[10px] text-lab-amber tabular-nums">
                      {profile.anomaly_rows}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || profile.inconsistent_label_rows === 0}
                    onClick={() => {
                      const hasLoc = profile.columns.some((c) => c.name === "location");
                      applyMutation.mutate({
                        operation: "standardize_categories",
                        column: hasLoc ? "location" : null,
                      });
                    }}
                    className="flex w-full items-center justify-between rounded-md border border-lab-border bg-lab-bg/70 px-2.5 py-1.5 text-left text-[11px] text-lab-text transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span>
                      {profile.columns.some((c) => c.name === "location")
                        ? "Standardise location"
                        : "Standardise categories"}
                    </span>
                    <span className="font-mono text-[10px] text-lab-amber tabular-nums">
                      {profile.inconsistent_label_rows}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || profile.duplicate_rows === 0}
                    onClick={() => applyMutation.mutate({ operation: "remove_duplicates" })}
                    className="flex w-full items-center justify-between rounded-md border border-lab-border bg-lab-bg/70 px-2.5 py-1.5 text-left text-[11px] text-lab-text transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span>Remove duplicates</span>
                    <span className="font-mono text-[10px] text-lab-rose tabular-nums">
                      {profile.duplicate_rows}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => applyMutation.mutate({ operation: "fix_dtypes" })}
                    className="flex w-full items-center justify-between rounded-md border border-lab-border bg-lab-bg/70 px-2.5 py-1.5 text-left text-[11px] text-lab-text transition-colors hover:border-lab-cyan/50 hover:text-lab-cyan disabled:opacity-40"
                  >
                    <span>Fix data types</span>
                    <span className="font-mono text-[10px] text-lab-dim">auto</span>
                  </button>
                </div>
              )}
            </div>

            {/* Group 2: Missing Values */}
            <div>
              <button
                type="button"
                onClick={() => toggleGroup("missing")}
                className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-lab-text hover:bg-lab-elevated/40"
              >
                <span className="inline-flex items-center gap-1.5">
                  {openGroups.missing ? (
                    <ChevronDown className="h-3.5 w-3.5 text-lab-dim" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-lab-dim" />
                  )}
                  Missing values
                </span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    profile.missing_cells > 0 ? "text-lab-amber" : "text-lab-emerald"
                  }`}
                >
                  {profile.missing_cells}
                </span>
              </button>

              {openGroups.missing && (
                <div className="space-y-2 px-3 pb-3 pt-1">
                  <select
                    value={missingCol}
                    onChange={(e) => setMissingCol(e.target.value)}
                    className="w-full rounded border border-lab-borderStrong bg-lab-bg px-2 py-1 font-mono text-[11px] text-lab-text focus:border-lab-cyan/60 focus:outline-none"
                  >
                    <option value="">All columns</option>
                    {profile.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.missing_count})
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy || !selectedMissingIsNumeric}
                      onClick={() =>
                        applyMutation.mutate({
                          operation: "impute_median",
                          column: missingCol || null,
                        })
                      }
                      className="rounded border border-lab-border bg-lab-bg/70 px-2 py-1.5 text-[11px] text-lab-text hover:border-lab-cyan/50 hover:text-lab-cyan disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Median fill
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !selectedMissingIsNumeric}
                      onClick={() =>
                        applyMutation.mutate({
                          operation: "impute_mean",
                          column: missingCol || null,
                        })
                      }
                      className="rounded border border-lab-border bg-lab-bg/70 px-2 py-1.5 text-[11px] text-lab-text hover:border-lab-cyan/50 hover:text-lab-cyan disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Mean fill
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        applyMutation.mutate({
                          operation: "impute_mode",
                          column: missingCol || null,
                        })
                      }
                      className="rounded border border-lab-border bg-lab-bg/70 px-2 py-1.5 text-[11px] text-lab-text hover:border-lab-cyan/50 hover:text-lab-cyan disabled:opacity-40"
                    >
                      Mode fill
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        applyMutation.mutate({
                          operation: "remove_missing_rows",
                          column: missingCol || null,
                        })
                      }
                      className="rounded border border-lab-rose/35 bg-lab-rose/10 px-2 py-1.5 text-[11px] text-lab-rose hover:bg-lab-rose/20 disabled:opacity-40"
                    >
                      Drop rows
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Group 3: Outliers (IQR) */}
            <div>
              <button
                type="button"
                onClick={() => toggleGroup("outliers")}
                className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-lab-text hover:bg-lab-elevated/40"
              >
                <span className="inline-flex items-center gap-1.5">
                  {openGroups.outliers ? (
                    <ChevronDown className="h-3.5 w-3.5 text-lab-dim" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-lab-dim" />
                  )}
                  IQR outliers
                </span>
                <span className="font-mono text-[10px] text-lab-amber tabular-nums">
                  {outlierReport?.outlier_count ?? 0}
                </span>
              </button>

              {openGroups.outliers && (
                <div className="space-y-2 px-3 pb-3 pt-1">
                  <select
                    value={outlierCol}
                    onChange={(e) => setOutlierCol(e.target.value)}
                    className="w-full rounded border border-lab-borderStrong bg-lab-bg px-2 py-1 font-mono text-[11px] text-lab-text"
                  >
                    <option value="">All numeric columns</option>
                    {numericCols.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <div>
                    <div className="flex justify-between font-mono text-[10px] text-lab-dim">
                      <span>IQR fence k</span>
                      <span className="text-lab-cyan">{iqrMultiplier}×</span>
                    </div>
                    <input
                      type="range"
                      min={1.0}
                      max={3.0}
                      step={0.25}
                      value={iqrMultiplier}
                      onChange={(e) => setIqrMultiplier(Number(e.target.value))}
                      className="mt-1 w-full accent-cyan-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        (Boolean(outlierCol) && (!outlierReport || outlierReport.outlier_count === 0))
                      }
                      onClick={() =>
                        applyMutation.mutate({
                          operation: "handle_outliers",
                          column: outlierCol || null,
                          outlier_strategy: "cap",
                          iqr_multiplier: iqrMultiplier,
                        })
                      }
                      className="rounded border border-lab-cyan/40 bg-lab-cyan/10 px-2 py-1.5 text-[11px] font-medium text-lab-cyan hover:bg-lab-cyan/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Cap (Winsorize)
                    </button>
                    <button
                      type="button"
                      disabled={
                        isBusy ||
                        (Boolean(outlierCol) && (!outlierReport || outlierReport.outlier_count === 0))
                      }
                      onClick={() =>
                        applyMutation.mutate({
                          operation: "handle_outliers",
                          column: outlierCol || null,
                          outlier_strategy: "remove",
                          iqr_multiplier: iqrMultiplier,
                        })
                      }
                      className="rounded border border-lab-rose/35 bg-lab-rose/10 px-2 py-1.5 text-[11px] text-lab-rose hover:bg-lab-rose/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Remove rows
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab("outliers")}
                    className="w-full text-left font-mono text-[10px] text-lab-cyan hover:underline"
                  >
                    Inspect {outlierReport?.outlier_count ?? 0} outlier rows →
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom of Left Rail: Cleaning Steps Stack (Data Wrangler style) */}
          <div className="mt-auto border-t border-lab-border bg-lab-elevated">
            <div className="flex items-center justify-between border-b border-lab-border px-3 py-2 text-[11px] font-semibold text-lab-text">
              <span>Cleaning steps</span>
              <span className="font-mono text-[10px] text-lab-dim tabular-nums">
                {history.length} applied
              </span>
            </div>
            <ol className="max-h-44 divide-y divide-lab-border/60 overflow-y-auto font-mono text-[10px]">
              <li className="px-3 py-1.5 text-lab-dim">
                0. Load{" "}
                {session.dataset_status.is_synthetic
                  ? "synthetic dataset"
                  : session.experiment.dataset.name}{" "}
                ({session.experiment.dataset.record_count}×
                {session.experiment.dataset.feature_columns.length +
                  (session.experiment.dataset.target_column ? 1 : 0)}
                )
              </li>
              {[...history].reverse().map((step, idx) => (
                <li
                  key={step.id}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 text-lab-text"
                >
                  <span className="truncate">
                    {idx + 1}. {step.operation.replace(/_/g, " ")}
                    {step.column ? ` (${step.column})` : ""}
                  </span>
                  <span className="shrink-0 text-lab-cyan tabular-nums">
                    {step.rows_after}r
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </aside>

        {/* Right Main Pane: Tabs + Live Data Grid / Outlier Inspector / Cleaning Log */}
        <div className="min-w-0 space-y-3 xl:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2">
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

            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px] tabular-nums text-lab-muted">
              <span>
                Missing:{" "}
                <strong
                  className={profile.missing_cells > 0 ? "text-lab-amber" : "text-lab-emerald"}
                >
                  {profile.missing_cells}
                </strong>
              </span>
              <span className="text-lab-borderStrong">·</span>
              <span>
                Dups:{" "}
                <strong
                  className={profile.duplicate_rows > 0 ? "text-lab-rose" : "text-lab-emerald"}
                >
                  {profile.duplicate_rows}
                </strong>
              </span>
              <span className="text-lab-borderStrong">·</span>
              <span>
                Bad labels:{" "}
                <strong
                  className={
                    profile.inconsistent_label_rows > 0 ? "text-lab-amber" : "text-lab-emerald"
                  }
                >
                  {profile.inconsistent_label_rows}
                </strong>
              </span>
            </div>
          </div>

          <div key={activeTab} className="animate-phase-in">
            {activeTab === "grid" && (
              <InteractiveDataTable
                sessionId={session.session_id}
                columnProfiles={profile.columns}
                onInspectColumn={handleInspectColumnFromGrid}
              />
            )}

            {activeTab === "outliers" && outlierReport && (
              <section className="overflow-hidden rounded-lg border border-lab-border bg-lab-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lab-border bg-lab-elevated/40 px-4 py-2.5">
                  <div className="text-xs font-medium text-lab-text">
                    IQR outlier inspection · <code className="text-lab-cyan">{outlierReport.column}</code>{" "}
                    (k={iqrMultiplier})
                  </div>
                  {loadingOutliers && (
                    <span className="font-mono text-[10px] text-lab-cyan">Updating...</span>
                  )}
                </div>

                <div className="grid grid-cols-2 divide-y divide-lab-border border-b border-lab-border sm:grid-cols-5 sm:divide-x sm:divide-y-0">
                  {[
                    ["Q1", outlierReport.q1],
                    ["Q3", outlierReport.q3],
                    ["IQR", outlierReport.iqr],
                    ["Lower fence", outlierReport.lower_fence],
                    ["Upper fence", outlierReport.upper_fence],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="px-3.5 py-2.5 font-mono text-xs">
                      <div className="text-[10px] text-lab-dim">{label}</div>
                      <div className="mt-0.5 font-semibold text-lab-text tabular-nums">
                        {Number(val).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>

                {outlierReport.outlier_count === 0 ? (
                  <div className="p-6 text-xs text-lab-emerald">
                    No IQR outliers detected in <code>{outlierReport.column}</code> at k=
                    {iqrMultiplier}.
                  </div>
                ) : (
                  <div className="max-h-96 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-lab-border bg-lab-elevated font-mono text-[10px] text-lab-muted">
                        <tr>
                          <th className="px-3 py-2">Row</th>
                          <th className="px-3 py-2">{outlierReport.column}</th>
                          <th className="px-3 py-2">Fence violation</th>
                          <th className="px-3 py-2">Location</th>
                          <th className="px-3 py-2 text-right">Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-lab-border/60 font-mono text-[11px]">
                        {outlierReport.outliers.map((item) => (
                          <tr key={`${item.row_index}-${item.value}`} className="hover:bg-lab-elevated/35">
                            <td className="px-3 py-1.5 text-lab-dim tabular-nums">
                              #{item.row_index}
                            </td>
                            <td className="px-3 py-1.5 font-semibold text-lab-amber tabular-nums">
                              {item.value.toLocaleString()}
                            </td>
                            <td className="px-3 py-1.5">
                              <StatusBadge tone="rose">
                                {item.reason === "below_lower_fence" ? "below lower" : "above upper"}
                              </StatusBadge>
                            </td>
                            <td className="px-3 py-1.5 text-lab-muted">
                              {item.record.location ?? "NULL"}
                            </td>
                            <td className="px-3 py-1.5 text-right text-lab-cyan tabular-nums">
                              {typeof item.record.price === "number"
                                ? `$${item.record.price.toLocaleString()}`
                                : "NULL"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {activeTab === "log" && (
              <section className="overflow-hidden rounded-lg border border-lab-border bg-lab-surface">
                {history.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No cleaning operations applied yet"
                      description="Run any transformation from the Operations rail on the left. Each step is logged with before/after row counts and can be undone."
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-lab-border">
                    {history.map((entry, idx) => (
                      <div key={entry.id} className="p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <StatusBadge tone={idx === 0 ? "cyan" : "slate"}>
                              {entry.operation.replace(/_/g, " ")}
                            </StatusBadge>
                            <span className="font-medium text-lab-text">{entry.summary}</span>
                          </div>
                          <span className="font-mono text-[11px] text-lab-dim tabular-nums">
                            Rows {entry.rows_before}→{entry.rows_after} · Missing{" "}
                            {entry.missing_before}→{entry.missing_after}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] text-lab-muted">{entry.why_it_matters}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
