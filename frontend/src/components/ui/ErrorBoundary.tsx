import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Klarsyn ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="lab-paper-dots flex min-h-screen flex-col items-center justify-center p-6 text-lab-text">
          <div className="w-full max-w-md rounded-xl border border-lab-borderStrong bg-lab-surface p-6 text-center">
            <h1 className="text-base font-semibold text-lab-text">Something went wrong</h1>
            <p className="mt-2 font-mono text-xs text-lab-muted">{this.state.message}</p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="lab-brutal-btn rounded-lg bg-lab-emerald/20 px-4 py-2 text-xs font-semibold text-lab-emerald"
              >
                Reload page
              </button>
              <a
                href="/"
                className="lab-brutal-btn rounded-lg bg-lab-surface px-4 py-2 text-xs font-medium text-lab-text"
              >
                Back to Gallery
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

