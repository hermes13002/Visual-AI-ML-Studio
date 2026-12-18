import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { ExperimentSession } from "../../types/experiment";
import { useStudioStore, type BottomDrawerTab } from "../../store/useStudioStore";

interface BottomDrawerProps {
  session: ExperimentSession;
}

export function BottomDrawer({ session }: BottomDrawerProps) {
  const {
    bottomDrawerOpen,
    bottomDrawerTab,
    toggleBottomDrawer,
    setBottomDrawerOpen,
  } = useStudioStore();

  const { dataset_status: ds, recent_events: events, experiment_code } = session;
  const issueCount =
    ds.missing_cell_count +
    ds.duplicate_row_count +
    ds.anomaly_row_count +
    ds.inconsistent_label_count;

  const tabs: { id: BottomDrawerTab; label: string; count?: number }[] = [
    { id: "session_log", label: "Session log", count: events.length },
    { id: "quality_issues", label: "Quality checks", count: issueCount },
  ];

  return (
    <div className="shrink-0 border-t border-lab-border bg-lab-surface">
      {/* Collapsible Drawer Body */}
      {bottomDrawerOpen && (
        <div className="flex h-48 flex-col border-b border-lab-border bg-lab-elevated/90">
          <div className="flex items-center justify-between border-b border-lab-border px-3 py-1.5">
            <div className="flex items-center gap-4">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => toggleBottomDrawer(tab.id)}
                  className={`border-b-2 pb-1 text-[11px] font-medium transition-colors ${
                    bottomDrawerTab === tab.id
                      ? "border-lab-cyan text-lab-text"
                      : "border-transparent text-lab-dim hover:text-lab-muted"
                  }`}
                >
                  {tab.label}
                  {tab.count !== undefined && (
                    <span className="ml-1.5 font-mono text-[10px] text-lab-dim tabular-nums">
                      ({tab.count})
                    </span>
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setBottomDrawerOpen(false)}
              className="rounded p-1 text-lab-dim hover:bg-lab-elevated hover:text-lab-text"
              title="Close panel"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-2.5 font-mono text-[11px]">
            {bottomDrawerTab === "session_log" ? (
              <div className="divide-y divide-lab-border/60">
                {events.map((evt, idx) => (
                  <div
                    key={`${evt.timestamp}-${idx}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5"
                  >
                    <span className="text-[10px] text-lab-dim tabular-nums">
                      {new Date(evt.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </span>
                    <span className="text-[10px] text-lab-cyan">
                      [{evt.event_type.replace(/_/g, " ")}]
                    </span>
                    <span className="text-lab-muted">{evt.message}</span>
                    {evt.invalidated_phases.length > 0 && (
                      <span className="text-[10px] text-lab-amber">
                        (invalidated {evt.invalidated_phases.length} downstream phase(s))
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-lab-muted tabular-nums">
                  <span>
                    Missing cells:{" "}
                    <strong className={ds.missing_cell_count > 0 ? "text-lab-amber" : "text-lab-emerald"}>
                      {ds.missing_cell_count}
                    </strong>
                  </span>
                  <span>
                    Duplicates:{" "}
                    <strong className={ds.duplicate_row_count > 0 ? "text-lab-rose" : "text-lab-emerald"}>
                      {ds.duplicate_row_count}
                    </strong>
                  </span>
                  <span>
                    Out-of-bounds anomalies:{" "}
                    <strong className={ds.anomaly_row_count > 0 ? "text-lab-amber" : "text-lab-emerald"}>
                      {ds.anomaly_row_count}
                    </strong>
                  </span>
                  <span>
                    Inconsistent labels:{" "}
                    <strong className={ds.inconsistent_label_count > 0 ? "text-lab-amber" : "text-lab-emerald"}>
                      {ds.inconsistent_label_count}
                    </strong>
                  </span>
                </div>
                <p className="font-sans text-[11px] text-lab-dim">
                  {issueCount > 0
                    ? "Open Phase 02 (Data Cleaning) to standardise labels, deduplicate rows, impute missing values, or cap/remove IQR outliers."
                    : "No missing cells, duplicates, domain anomalies, or inconsistent labels remain in the active dataset."}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Persistent VS Code-style Bottom Status Bar */}
      <footer className="flex h-7 items-center justify-between px-3 font-mono text-[11px] text-lab-muted">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => toggleBottomDrawer("session_log")}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-lab-elevated hover:text-lab-text ${
              bottomDrawerOpen && bottomDrawerTab === "session_log" ? "text-lab-cyan" : ""
            }`}
            title="Toggle Session Log drawer"
          >
            <span>Session log ({events.length})</span>
            {bottomDrawerOpen ? (
              <ChevronDown className="h-3 w-3 text-lab-dim" />
            ) : (
              <ChevronUp className="h-3 w-3 text-lab-dim" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleBottomDrawer("quality_issues")}
            className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-colors hover:bg-lab-elevated hover:text-lab-text ${
              bottomDrawerOpen && bottomDrawerTab === "quality_issues" ? "text-lab-amber" : ""
            }`}
            title="Toggle Quality Checks drawer"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                issueCount > 0 ? "bg-lab-amber" : "bg-lab-emerald"
              }`}
            />
            <span className="tabular-nums">{issueCount} quality issues</span>
          </button>
        </div>

        <div className="hidden items-center gap-2.5 text-[11px] text-lab-muted sm:flex">
          <span>
            <span className="text-lab-cyan">{ds.stage}</span> {ds.row_count}×{ds.column_count}
          </span>
          <span className="text-lab-borderStrong">·</span>
          {ds.is_synthetic ? (
            <span className="text-lab-amber">synthetic (seed {ds.random_seed})</span>
          ) : (
            <span
              className="max-w-[180px] truncate text-lab-emerald"
              title={`Uploaded CSV: ${session.experiment.dataset.name}`}
            >
              uploaded CSV ({session.experiment.dataset.name})
            </span>
          )}
          <span className="text-lab-borderStrong">·</span>
          <span className="text-lab-dim">{experiment_code}</span>
        </div>
      </footer>
    </div>
  );
}
