import { apiRequest } from "./client";
import type { ExperimentSession } from "../types/experiment";
import type {
  DerivedFeatureName,
  FeatureEngineeringStateResponse,
  FeaturePreviewResponse,
  SplitConfigRequest,
  SplitPreprocessingResponse,
} from "../types/splittingFeatures";

export function fetchSplittingState(sessionId: string): Promise<SplitPreprocessingResponse> {
  return apiRequest<SplitPreprocessingResponse>(`/api/sessions/${sessionId}/splitting`);
}

export function configureSplitting(
  sessionId: string,
  payload: SplitConfigRequest,
): Promise<SplitPreprocessingResponse> {
  return apiRequest<SplitPreprocessingResponse>(`/api/sessions/${sessionId}/splitting/configure`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchFeatureEngineeringState(
  sessionId: string,
): Promise<FeatureEngineeringStateResponse> {
  return apiRequest<FeatureEngineeringStateResponse>(`/api/sessions/${sessionId}/features`);
}

export function fetchFeaturePreview(
  sessionId: string,
  feature: DerivedFeatureName,
): Promise<FeaturePreviewResponse> {
  return apiRequest<FeaturePreviewResponse>(
    `/api/sessions/${sessionId}/features/preview?feature=${encodeURIComponent(feature)}`,
  );
}

export function addDerivedFeature(
  sessionId: string,
  featureName: DerivedFeatureName,
): Promise<FeatureEngineeringStateResponse> {
  return apiRequest<FeatureEngineeringStateResponse>(`/api/sessions/${sessionId}/features/add`, {
    method: "POST",
    body: JSON.stringify({ feature_name: featureName }),
  });
}

export function removeDerivedFeature(
  sessionId: string,
  featureName: DerivedFeatureName,
): Promise<FeatureEngineeringStateResponse> {
  return apiRequest<FeatureEngineeringStateResponse>(
    `/api/sessions/${sessionId}/features/remove`,
    {
      method: "POST",
      body: JSON.stringify({ feature_name: featureName }),
    },
  );
}

export function completeFeatureEngineeringPhase(sessionId: string): Promise<ExperimentSession> {
  return apiRequest<ExperimentSession>(
    `/api/sessions/${sessionId}/phases/feature-engineering/complete`,
    { method: "POST" },
  );
}

