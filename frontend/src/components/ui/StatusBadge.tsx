import type { ReactNode } from "react";

type BadgeTone = "cyan" | "violet" | "emerald" | "amber" | "rose" | "slate";

const TONE_CLASSES: Record<BadgeTone, string> = {
  cyan: "border-lab-cyan/30 bg-lab-cyan/10 text-lab-cyan",
  violet: "border-lab-violet/30 bg-lab-violet/10 text-lab-violet",
  emerald: "border-lab-emerald/30 bg-lab-emerald/10 text-lab-emerald",
  amber: "border-lab-amber/30 bg-lab-amber/10 text-lab-amber",
  rose: "border-lab-rose/30 bg-lab-rose/10 text-lab-rose",
  slate: "border-lab-borderStrong bg-lab-elevated text-lab-muted",
};

interface StatusBadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

export function StatusBadge({ tone = "slate", children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-tight ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

