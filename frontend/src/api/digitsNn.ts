import { apiRequest } from "./client";

export interface DigitsEpochHistory {
  epoch: number;
  train_loss: number;
  train_accuracy: number;
  test_accuracy: number;
}

export interface DigitsEpochSnapshot extends DigitsEpochHistory {
  W1: number[][]; // 64 x 32
  b1: number[];   // 32
  W2: number[][]; // 32 x 16
  b2: number[];   // 16
  W3: number[][]; // 16 x 10
  b3: number[];   // 10
}

export interface DigitsSample {
  id: number;
  true_label: number;
  predicted_label: number;
  confidence: number;
  pixels: number[]; // 64 values in [0, 1]
}

export interface DigitsNnPayload {
  architecture: number[];
  parameter_count: number;
  train_size: number;
  test_size: number;
  total_epochs: number;
  final_test_accuracy: number;
  history: DigitsEpochHistory[];
  snapshots: DigitsEpochSnapshot[];
  samples: DigitsSample[];
  mistakes: DigitsSample[];
}

export function fetchDigitsNn(): Promise<DigitsNnPayload> {
  return apiRequest<DigitsNnPayload>("/api/labs/digits-nn");
}

