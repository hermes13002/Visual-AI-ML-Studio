import { Moon, Sun } from "lucide-react";
import { useStudioStore } from "../../store/useStudioStore";

export function ThemeToggleButton() {
  const { theme, toggleTheme } = useStudioStore();
  const isPaper = theme === "paper";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isPaper ? "Switch to Dark Lab theme" : "Switch to Warm Paper theme"}
      aria-label={isPaper ? "Switch to Dark Lab theme" : "Switch to Warm Paper theme"}
      className="inline-flex items-center gap-1.5 rounded-lg border border-lab-borderStrong bg-lab-surface px-2.5 py-1.5 font-mono text-[11px] font-medium text-lab-text transition-colors hover:bg-lab-elevated"
    >
      {isPaper ? (
        <>
          <Moon className="h-3.5 w-3.5 text-lab-muted" />
          <span className="hidden sm:inline">Dark</span>
        </>
      ) : (
        <>
          <Sun className="h-3.5 w-3.5 text-lab-amber" />
          <span className="hidden sm:inline">Paper</span>
        </>
      )}
    </button>
  );
}

