import { AlertTriangle, Inbox, Loader2 } from "lucide-react";

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = "Loading laboratory state..." }: LoadingStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-lab-border bg-lab-surface/70 px-6 py-12 text-center">
      <Loader2 className="h-5 w-5 animate-spin text-lab-cyan" />
      <p className="text-sm text-lab-muted">{label}</p>
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-lab-rose/30 bg-lab-rose/5 p-5">
      <div className="flex items-center gap-2 text-lab-rose">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <p className="text-sm text-lab-muted">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-lab-borderStrong bg-lab-elevated px-3 py-1.5 text-xs font-medium text-lab-text transition-colors hover:border-lab-cyan/60 hover:text-lab-cyan"
        >
          Retry request
        </button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-lab-border bg-lab-surface/40 px-6 py-10 text-center">
      <Inbox className="h-5 w-5 text-lab-dim" />
      <h3 className="text-sm font-medium text-lab-text">{title}</h3>
      <p className="max-w-md text-xs text-lab-muted">{description}</p>
    </div>
  );
}

