import { apiRequest } from "./client";
import type {
  DecisionPathResponse,
  ForestTreeResponse,
  ModelTrainingResponse,
  TrainModelRequest,
} from "../types/modelTraining";

export function fetchModelState(sessionId: string): Promise<ModelTrainingResponse> {
  return apiRequest<ModelTrainingResponse>(`/api/sessions/${sessionId}/model`);
}

export function trainDecisionTree(
  sessionId: string,
  payload: TrainModelRequest,
): Promise<ModelTrainingResponse> {
  return apiRequest<ModelTrainingResponse>(`/api/sessions/${sessionId}/model/train`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchDecisionPath(
  sessionId: string,
  dataset: "test" | "train",
  rowIndex: number,
): Promise<DecisionPathResponse> {
  return apiRequest<DecisionPathResponse>(
    `/api/sessions/${sessionId}/model/decision-path?dataset=${dataset}&row_index=${rowIndex}`,
  );
}

export function fetchForestMemberTree(
  sessionId: string,
  treeIndex: number,
): Promise<ForestTreeResponse> {
  return apiRequest<ForestTreeResponse>(
    `/api/sessions/${sessionId}/model/forest-tree?tree_index=${treeIndex}`,
  );
}
