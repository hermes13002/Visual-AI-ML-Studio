import { apiRequest } from "./client";
import type { ExperimentSession } from "../types/experiment";
import type {
  CompareConfigRequest,
  EvaluationOverviewResponse,
  InferenceSchemaResponse,
  LiveInferenceRequest,
  LiveInferenceResponse,
} from "../types/evaluationInference";

export function fetchEvaluationOverview(sessionId: string): Promise<EvaluationOverviewResponse> {
  return apiRequest<EvaluationOverviewResponse>(`/api/sessions/${sessionId}/evaluation`);
}

export function saveCurrentComparisonRun(
  sessionId: string,
  label?: string,
): Promise<EvaluationOverviewResponse> {
  const qs = label ? `?label=${encodeURIComponent(label)}` : "";
  return apiRequest<EvaluationOverviewResponse>(
    `/api/sessions/${sessionId}/evaluation/save-current${qs}`,
    { method: "POST" },
  );
}

export function compareHyperparameterConfig(
  sessionId: string,
  payload: CompareConfigRequest,
): Promise<EvaluationOverviewResponse> {
  return apiRequest<EvaluationOverviewResponse>(`/api/sessions/${sessionId}/evaluation/compare`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function activateSavedRun(
  sessionId: string,
  runId: string,
): Promise<EvaluationOverviewResponse> {
  return apiRequest<EvaluationOverviewResponse>(
    `/api/sessions/${sessionId}/evaluation/compare/${runId}/activate`,
    { method: "POST" },
  );
}

export function deleteSavedRun(
  sessionId: string,
  runId: string,
): Promise<EvaluationOverviewResponse> {
  return apiRequest<EvaluationOverviewResponse>(
    `/api/sessions/${sessionId}/evaluation/compare/${runId}`,
    { method: "DELETE" },
  );
}

export function completeEvaluationPhase(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(`/api/sessions/${sessionId}/phases/evaluation/complete`, {
    method: "POST",
  });
}

export function fetchInferenceSchema(sessionId: string): Promise<InferenceSchemaResponse> {
  return apiRequest<InferenceSchemaResponse>(`/api/sessions/${sessionId}/inference/schema`);
}

export function runDynamicInferenceApi(
  sessionId: string,
  features: Record<string, string | number | null>,
): Promise<LiveInferenceResponse> {
  return apiRequest<LiveInferenceResponse>(`/api/sessions/${sessionId}/inference/predict-dynamic`, {
    method: "POST",
    body: JSON.stringify({ features }),
  });
}

export function runLiveInferenceApi(
  sessionId: string,
  payload: LiveInferenceRequest,
): Promise<LiveInferenceResponse> {
  return apiRequest<LiveInferenceResponse>(`/api/sessions/${sessionId}/inference/predict`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
