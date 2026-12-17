import { apiRequest } from "./client";
import type { ExperimentSession } from "../types/experiment";
import type {
  AnalysisBuilderRequest,
  AnalysisBuilderResponse,
  CleaningOperationRequest,
  CleaningStateResponse,
  EdaOverviewResponse,
  OutlierInspectionResponse,
} from "../types/cleaningEda";

export function fetchCleaningState(sessionId: string): Promise<CleaningStateResponse> {
  return apiRequest<CleaningStateResponse>(`/api/sessions/${sessionId}/cleaning`);
}

export function applyCleaningOperationApi(
  sessionId: string,
  payload: CleaningOperationRequest,
): Promise<CleaningStateResponse> {
  return apiRequest<CleaningStateResponse>(`/api/sessions/${sessionId}/cleaning/apply`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function undoCleaningOperationApi(sessionId: string): Promise<CleaningStateResponse> {
  return apiRequest<CleaningStateResponse>(`/api/sessions/${sessionId}/cleaning/undo`, {
    method: "POST",
  });
}

export function fetchOutlierInspection(
  sessionId: string,
  column: string,
  iqrMultiplier = 1.5,
): Promise<OutlierInspectionResponse> {
  const qs = new URLSearchParams({
    column,
    iqr_multiplier: String(iqrMultiplier),
  });
  return apiRequest<OutlierInspectionResponse>(
    `/api/sessions/${sessionId}/cleaning/outliers?${qs.toString()}`,
  );
}

export function completeDataCleaningPhase(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(
    `/api/sessions/${sessionId}/phases/data-cleaning/complete`,
    { method: "POST" },
  );
}

export function fetchEdaOverview(sessionId: string): Promise<EdaOverviewResponse> {
  return apiRequest<EdaOverviewResponse>(`/api/sessions/${sessionId}/eda/overview`);
}

export function runAnalysisBuilder(
  sessionId: string,
  payload: AnalysisBuilderRequest,
): Promise<AnalysisBuilderResponse> {
  return apiRequest<AnalysisBuilderResponse>(`/api/sessions/${sessionId}/eda/analyze`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function completeEdaPhase(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(`/api/sessions/${sessionId}/phases/eda/complete`, {
    method: "POST",
  });
}

