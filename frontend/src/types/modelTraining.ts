import type { ExperimentSession } from "./experiment";

export type AlgorithmType = "decision_tree" | "linear_regression" | "random_forest";
export type TreeCriterion = "squared_error" | "friedman_mse" | "absolute_error" | "poisson";

export interface TrainModelRequest {
  algorithm: AlgorithmType;
  max_depth: number | null;
  min_samples_split: number;
  min_samples_leaf: number;
  criterion: TreeCriterion;
  random_state: number;
  n_estimators?: number;
  fit_intercept?: boolean;
  alpha?: number;
}

export interface TreeNodeData {
  node_id: number;
  depth: number;
  is_leaf: boolean;
  feature_name: string | null;
  threshold: number | null;
  split_rule: string | null;
  left_child_id: number | null;
  right_child_id: number | null;
  samples: number;
  predicted_value: number;
  impurity: number;
}

export interface FeatureImportanceItem {
  feature: string;
  importance: number;
}

export interface CoefficientItem {
  feature: string;
  coefficient: number;
}

export interface ObservationOption {
  dataset: "test" | "train";
  row_index: number;
  actual_price: number;
  predicted_price: number;
  summary_label: string;
}

export interface DecisionPathStep {
  node_id: number;
  depth: number;
  is_leaf: boolean;
  feature_name: string | null;
  threshold: number | null;
  observation_value: number | null;
  direction: "left" | "right" | "leaf";
  rule_text: string;
  predicted_value: number;
  samples: number;
}

export interface DecisionPathResponse {
  session_id: string;
  dataset: "test" | "train";
  row_index: number;
  actual_price: number;
  predicted_price: number;
  residual: number;
  input_features: Record<string, string | number | null>;
  node_ids: number[];
  steps: DecisionPathStep[];
}

export interface ForestTreeResponse {
  session_id: string;
  tree_index: number;
  total_trees: number;
  tree_depth: number;
  node_count: number;
  leaf_count: number;
  nodes: TreeNodeData[];
}

export interface ModelTrainingResponse {
  session: ExperimentSession;
  trained: boolean;
  algorithm: AlgorithmType;
  algorithm_label: string;
  hyperparameters: TrainModelRequest | null;
  training_duration_ms: number | null;
  training_samples: number;
  test_samples: number;
  tree_depth: number;
  node_count: number;
  leaf_count: number;
  n_estimators: number | null;
  intercept: number | null;
  train_r2: number | null;
  test_r2: number | null;
  test_rmse: number | null;
  test_mae: number | null;
  encoded_feature_names: string[];
  feature_importances: FeatureImportanceItem[];
  coefficients: CoefficientItem[];
  nodes: TreeNodeData[];
  sample_observations: ObservationOption[];
}
