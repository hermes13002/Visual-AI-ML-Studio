import { CheckCircle2, CircleDot, Lock } from "lucide-react";
import type { PhaseId, PhaseState } from "../../types/experiment";

interface WorkflowSidebarProps {
  phases: PhaseState[];
  selectedPhase: PhaseId;
  onSelectPhase: (phaseId: PhaseId) => void;
}

export function WorkflowSidebar({
  phases,
  selectedPhase,
  onSelectPhase,
}: WorkflowSidebarProps) {
  const completedCount = phases.filter((p) => p.status === "completed").length;
  const progressPct = phases.length > 0 ? Math.round((completedCount / phases.length) * 100) : 0;

  return (
    <div className="relative shrink-0 border-b border-lab-border bg-lab-surface/95">
      <div className="flex items-center gap-3 px-3 py-2">
        <div className="hidden shrink-0 items-center gap-2 pr-1 font-mono text-[11px] text-lab-dim md:flex">
          <span className="font-medium text-lab-muted">Pipeline</span>
          <span className="text-lab-cyan tabular-nums">
            {completedCount}/{phases.length}
          </span>
        </div>

        <nav
          className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-0.5"
          aria-label="Experiment workflow phases"
        >
          {phases.map((phase, idx) => {
            const isLocked = phase.status === "locked";
            const isCompleted = phase.status === "completed";
            const isSelected = selectedPhase === phase.id;
            const prevTitle = idx > 0 ? phases[idx - 1].title : "";

            return (
              <button
                key={phase.id}
                type="button"
                disabled={isLocked}
                onClick={() => onSelectPhase(phase.id)}
                title={
                  isLocked
                    ? `Locked: Complete Phase ${idx} (${prevTitle}) first`
                    : `${phase.title} — ${phase.short_description}`
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-lab-cyan/50 bg-lab-cyan/15 text-lab-text"
                    : isLocked
                      ? "cursor-not-allowed border-transparent bg-transparent text-lab-dim opacity-60"
                      : "border-lab-border bg-lab-bg/50 text-lab-muted hover:border-lab-borderStrong hover:bg-lab-elevated hover:text-lab-text"
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-lab-emerald" />
                ) : isLocked ? (
                  <Lock className="h-3 w-3 shrink-0 text-lab-dim" />
                ) : (
                  <CircleDot className="h-3.5 w-3.5 shrink-0 text-lab-cyan" />
                )}
                <span className="font-mono text-[10px] text-lab-dim">0{phase.index}</span>
                <span className="whitespace-nowrap">{phase.title}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Subtle hairline progress indicator along bottom edge */}
      <div className="h-0.5 w-full bg-lab-bg">
        <div
          className="h-full bg-lab-cyan transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
