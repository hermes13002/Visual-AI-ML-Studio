import { useState } from "react";
import { ArrowLeft, PanelRight, PanelTop, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { useStudioStore } from "../../store/useStudioStore";
import { ThemeToggleButton } from "../ui/ThemeToggleButton";
import type { ExperimentSession, PhaseId } from "../../types/experiment";

interface TopBarProps {
  session: ExperimentSession;
  selectedPhase: PhaseId;
  onReset: () => void;
  isResetting: boolean;
}

export function TopBar({ session, selectedPhase, onReset, isResetting }: TopBarProps) {
  const { model_status: model } = session;
  const [confirmingReset, setConfirmingReset] = useState(false);

  const {
    leftSidebarOpen,
    rightPanelOpen,
    toggleLeftSidebar,
    toggleRightPanel,
  } = useStudioStore();

  const activePhase = session.phases.find((p) => p.id === selectedPhase);

  const handleConfirmReset = () => {
    setConfirmingReset(false);
    onReset();
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-lab-border bg-lab-surface px-3 py-2">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={toggleLeftSidebar}
          className={`rounded-lg p-1.5 transition-colors hover:bg-lab-elevated ${
            leftSidebarOpen ? "text-lab-cyan" : "text-lab-dim hover:text-lab-text"
          }`}
          title={leftSidebarOpen ? "Hide workflow bar" : "Show workflow bar"}
          aria-label="Toggle workflow bar"
        >
          <PanelTop className="h-4 w-4" />
        </button>

        <Link
          to="/"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-lab-muted transition-colors hover:bg-lab-elevated hover:text-lab-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Gallery
        </Link>

        <div className="hidden h-4 w-px bg-lab-border sm:block" />

        <div className="flex flex-wrap items-baseline gap-2">
          <h1 className="text-sm font-semibold tracking-tight text-lab-text">
            {session.experiment.title}
          </h1>
          <span className="text-lab-borderStrong">/</span>
          <span className="font-mono text-xs font-semibold text-lab-cyan">
            {session.experiment_code}
          </span>
          {activePhase && (
            <span className="hidden font-mono text-[11px] text-lab-dim md:inline">
              · {activePhase.title}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {model.trained && model.primary_metric_value !== null && (
          <span className="hidden font-mono text-[11px] font-medium text-lab-emerald tabular-nums sm:inline">
            {model.primary_metric_name}{" "}
            {model.task_type === "classification"
              ? `${(model.primary_metric_value * 100).toFixed(1)}%`
              : model.primary_metric_value.toFixed(3)}
          </span>
        )}

        <ThemeToggleButton />

        <button
          type="button"
          onClick={toggleRightPanel}
          className={`rounded p-1.5 transition-colors hover:bg-lab-elevated ${
            rightPanelOpen ? "text-lab-cyan" : "text-lab-dim hover:text-lab-text"
          }`}
          title={rightPanelOpen ? "Hide insights panel" : "Show insights panel"}
          aria-label="Toggle insights panel"
        >
          <PanelRight className="h-4 w-4" />
        </button>

        <div className="h-4 w-px bg-lab-border" />

        {confirmingReset ? (
          <div className="inline-flex items-center gap-1.5 rounded-md bg-lab-rose/10 px-2.5 py-1">
            <span className="text-[11px] font-medium text-lab-rose">Reset all?</span>
            <button
              type="button"
              disabled={isResetting}
              onClick={handleConfirmReset}
              className="rounded bg-lab-rose px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmingReset(false)}
              className="rounded px-2 py-0.5 text-[11px] text-lab-muted hover:text-lab-text"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            disabled={isResetting}
            className="inline-flex items-center gap-1.5 rounded-md border border-lab-borderStrong bg-lab-elevated px-2.5 py-1 text-xs font-medium text-lab-text transition-colors hover:border-lab-rose/50 hover:text-lab-rose disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className={`h-3 w-3 ${isResetting ? "animate-spin" : ""}`} />
            {isResetting ? "Resetting..." : "Reset"}
          </button>
        )}
      </div>
    </header>
  );
}
