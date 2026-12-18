import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, X } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  createExperimentSession,
  fetchExperimentSession,
  resetExperimentSession,
} from "../api/experiments";
import { BottomDrawer } from "../components/layout/BottomDrawer";
import { InsightsPanel } from "../components/layout/InsightsPanel";
import { TopBar } from "../components/layout/TopBar";
import { WorkflowSidebar } from "../components/layout/WorkflowSidebar";
import { DataCleaningPhase } from "../components/phases/data-cleaning/DataCleaningPhase";
import { DataUnderstandingPhase } from "../components/phases/data-understanding/DataUnderstandingPhase";
import { EdaPhase } from "../components/phases/eda/EdaPhase";
import { EvaluationTuningPhase } from "../components/phases/evaluation/EvaluationTuningPhase";
import { FeatureEngineeringPhase } from "../components/phases/features/FeatureEngineeringPhase";
import { LiveInferencePhase } from "../components/phases/inference/LiveInferencePhase";
import { ModelTrainingPhase } from "../components/phases/model-training/ModelTrainingPhase";
import { SplittingPreprocessingPhase } from "../components/phases/splitting/SplittingPreprocessingPhase";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/StateFeedback";
import { useStudioStore } from "../store/useStudioStore";
import type { PhaseId } from "../types/experiment";

export function ExperimentWorkspacePage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    selectedPhase,
    setSelectedPhase,
    setActiveSessionId,
    setCleaningFocusColumn,
    leftSidebarOpen,
    rightPanelOpen,
  } = useStudioStore();
  const [dismissedEventTs, setDismissedEventTs] = useState<string | null>(null);

  useEffect(() => {
    if (sessionId) {
      setActiveSessionId(sessionId);
    }
  }, [sessionId, setActiveSessionId]);

  const {
    data: session,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => fetchExperimentSession(sessionId!),
    enabled: Boolean(sessionId),
  });

  // Ensure selectedPhase never points to a locked phase (e.g. after reset or invalidation)
  useEffect(() => {
    if (!session) return;
    const current = session.phases.find((p) => p.id === selectedPhase);
    if (!current || current.status === "locked") {
      setSelectedPhase(session.current_phase);
    }
  }, [session, selectedPhase, setSelectedPhase]);

  const resetMutation = useMutation({
    mutationFn: () => resetExperimentSession(sessionId!),
    onSuccess: (freshSession) => {
      queryClient.setQueryData(["session", sessionId], freshSession);
      for (const key of [
        "dataset-profile",
        "dataset-preview",
        "cleaning-state",
        "outlier-inspection",
        "eda-overview",
        "splitting-state",
        "features-state",
        "feature-preview",
        "model-state",
        "decision-path",
        "evaluation-overview",
      ]) {
        queryClient.removeQueries({ queryKey: [key, sessionId] });
      }
      setDismissedEventTs(null);
      setSelectedPhase(freshSession.current_phase);
    },
  });

  if (!sessionId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lab-bg p-6">
        <EmptyState
          title="No active session selected"
          description="Return to the Experiment Gallery to start a new experiment."
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lab-bg p-6">
        <div className="w-full max-w-md">
          <LoadingState label={`Loading session #${sessionId}...`} />
        </div>
      </div>
    );
  }

  const startFreshMutation = useMutation({
    mutationFn: () => createExperimentSession("house-price-decision-tree"),
    onSuccess: (freshSession) => {
      queryClient.setQueryData(["session", freshSession.session_id], freshSession);
      setActiveSessionId(freshSession.session_id);
      setSelectedPhase(freshSession.current_phase);
      navigate(`/experiments/${freshSession.session_id}`, { replace: true });
    },
  });

  if (isError || !session) {
    const errMsg = error instanceof Error ? error.message : "";
    const isExpired =
      /not found|expired|404/i.test(errMsg) || !errMsg;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-lab-bg p-6">
        <div className="w-full max-w-lg">
          <ErrorState
            title={isExpired ? "Experiment session expired" : "Experiment session unavailable"}
            message={
              isExpired
                ? "Sessions are stored in memory and automatically expire after idle timeout or a server restart. Start a fresh session or return to the gallery."
                : errMsg
            }
            onRetry={() => refetch()}
          />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => startFreshMutation.mutate()}
            disabled={startFreshMutation.isPending}
            className="btn-neo-primary px-4 py-2 text-xs font-semibold"
          >
            {startFreshMutation.isPending ? "Creating fresh session..." : "Start fresh lab session"}
          </button>
          <Link
            to="/"
            className="btn-neo-secondary px-4 py-2 text-xs font-medium"
          >
            Return to Experiment Gallery
          </Link>
        </div>
      </div>
    );
  }

  const handleSelectPhase = (phaseId: PhaseId) => {
    const target = session.phases.find((p) => p.id === phaseId);
    if (target && target.status !== "locked") {
      setSelectedPhase(phaseId);
    }
  };

  const latestEvent = session.recent_events[0];
  const showInvalidationNotice =
    latestEvent &&
    latestEvent.invalidated_phases.length > 0 &&
    latestEvent.event_type !== "session_reset" &&
    latestEvent.timestamp !== dismissedEventTs;

  const clearedModelOrSplit =
    showInvalidationNotice &&
    latestEvent.invalidated_phases.some((p) => p !== "eda");

  return (
    <div className="lab-paper-dots flex min-h-screen flex-col text-lab-text lg:h-screen lg:overflow-hidden">
      <TopBar
        session={session}
        selectedPhase={selectedPhase}
        onReset={() => resetMutation.mutate()}
        isResetting={resetMutation.isPending}
      />

      {leftSidebarOpen && (
        <WorkflowSidebar
          phases={session.phases}
          selectedPhase={selectedPhase}
          onSelectPhase={handleSelectPhase}
        />
      )}

      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <main className="flex-1 overflow-y-auto p-4 sm:p-5">
          {showInvalidationNotice && (
            <div
              className={`mb-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
                clearedModelOrSplit
                  ? "border-lab-amber/35 bg-lab-amber/10 text-lab-amber"
                  : "border-lab-cyan/30 bg-lab-cyan/10 text-lab-cyan"
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <span className="font-semibold">
                    {clearedModelOrSplit ? "Downstream split/model reset:" : "Working dataset updated:"}
                  </span>{" "}
                  <span className="text-lab-text">{latestEvent.message}</span>{" "}
                  <span className="text-lab-muted">
                    {clearedModelOrSplit
                      ? `(${latestEvent.invalidated_phases.length} downstream phase(s) cleared to prevent stale splits or predictions.)`
                      : "(EDA will automatically reflect the updated rows.)"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedEventTs(latestEvent.timestamp)}
                className="rounded-full p-0.5 hover:bg-white/10"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div key={selectedPhase} className="animate-phase-in">
            {selectedPhase === "data_understanding" ? (
              <DataUnderstandingPhase
                session={session}
                onNavigateNext={() => setSelectedPhase("data_cleaning")}
              />
            ) : selectedPhase === "data_cleaning" ? (
              <DataCleaningPhase
                session={session}
                onNavigateToEda={() => setSelectedPhase("eda")}
              />
            ) : selectedPhase === "eda" ? (
              <EdaPhase
                session={session}
                onNavigateNext={() => setSelectedPhase("splitting_preprocessing")}
                onFixColumnInCleaning={(col) => {
                  setCleaningFocusColumn(col);
                  setSelectedPhase("data_cleaning");
                }}
              />
            ) : selectedPhase === "splitting_preprocessing" ? (
              <SplittingPreprocessingPhase
                session={session}
                onNavigateToFeatures={() => setSelectedPhase("feature_engineering")}
              />
            ) : selectedPhase === "feature_engineering" ? (
              <FeatureEngineeringPhase
                session={session}
                onNavigateNext={() => setSelectedPhase("model_training")}
              />
            ) : selectedPhase === "model_training" ? (
              <ModelTrainingPhase
                session={session}
                onNavigateNext={() => setSelectedPhase("evaluation_tuning")}
              />
            ) : selectedPhase === "evaluation_tuning" ? (
              <EvaluationTuningPhase
                session={session}
                onNavigateToInference={() => setSelectedPhase("live_inference")}
              />
            ) : (
              <LiveInferencePhase session={session} />
            )}
          </div>
        </main>

        {rightPanelOpen && <InsightsPanel session={session} selectedPhase={selectedPhase} />}
      </div>

      {/* VS Code-style Collapsible Bottom Drawer & Status Bar */}
      <BottomDrawer session={session} />
    </div>
  );
}
