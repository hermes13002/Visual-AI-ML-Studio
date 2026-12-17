import { apiRequest } from "./client";
import type {
  CreateCsvSessionRequest,
  ExperimentMetadata,
  ExperimentSession,
  RawDatasetPreview,
  TaskType,
  UpdateSessionConfigRequest,
} from "../types/experiment";
import type { AlgorithmSpec } from "../types/modelTraining";
import type {
  DatasetPreviewQueryParams,
  DatasetPreviewResponse,
  DatasetProfile,
} from "../types/profiling";

export function fetchExperimentCatalog(): Promise<ExperimentMetadata[]> {
  return apiRequest<ExperimentMetadata[]>("/api/experiments");
}

export function fetchAlgorithmRegistry(taskType?: TaskType): Promise<AlgorithmSpec[]> {
  const qs = taskType ? `?task_type=${encodeURIComponent(taskType)}` : "";
  return apiRequest<AlgorithmSpec[]>(`/api/algorithms${qs}`);
}

export function createExperimentSession(experimentId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ experiment_id: experimentId }),
  });
}

export function uploadCsvExperimentSession(
  payload: CreateCsvSessionRequest,
): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>("/api/sessions/upload-csv", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSessionConfig(
  sessionId: string,
  payload: UpdateSessionConfigRequest,
): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(`/api/sessions/${sessionId}/config`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchExperimentSession(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(`/api/sessions/${sessionId}`);
}

export function resetExperimentSession(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(`/api/sessions/${sessionId}/reset`, {
    method: "POST",
  });
}

export function fetchRawDatasetPreview(
  sessionId: string,
  limit = 25,
): Promise<RawDatasetPreview> {
  return apiRequest<RawDatasetPreview>(`/api/sessions/${sessionId}/dataset/raw?limit=${limit}`);
}

export function fetchDatasetProfile(sessionId: string): Promise<DatasetProfile> {
  return apiRequest<DatasetProfile>(`/api/sessions/${sessionId}/dataset/profile`);
}

export function fetchDatasetPreview(
  sessionId: string,
  params: DatasetPreviewQueryParams,
): Promise<DatasetPreviewResponse> {
  const qs = new URLSearchParams({
    page: String(params.page),
    page_size: String(params.pageSize),
    sort_dir: params.sortDir,
    quality_filter: params.qualityFilter,
  });
  if (params.sortBy) {
    qs.set("sort_by", params.sortBy);
  }
  if (params.search.trim()) {
    qs.set("search", params.search.trim());
  }
  return apiRequest<DatasetPreviewResponse>(
    `/api/sessions/${sessionId}/dataset/preview?${qs.toString()}`,
  );
}

export function completeDataUnderstandingPhase(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(
    `/api/sessions/${sessionId}/phases/data-understanding/complete`,
    { method: "POST" },
  );
}
