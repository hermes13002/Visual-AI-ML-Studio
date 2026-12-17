import type { ExperimentSession, TaskType } from "./experiment";

export type AlgorithmType = string;
export type TreeCriterion = string;

export interface HyperparamSpec {
  name: string;
  label: string;
  kind: "int" | "float" | "select" | "bool" | "nullable_int";
  default: string | number | boolean | null;
  min: number | null;
  max: number | null;
  step: number | null;
  options: string[];
  description: string;
}

export interface AlgorithmSpec {
  id: string;
  name: string;
  sklearn_class: string;
  task_type: TaskType;
  family: "tree" | "ensemble" | "linear" | "neighbors" | "clustering";
  requires_scaling: boolean;
  supports_tree_viz: boolean;
  supports_coefficients: boolean;
  supports_feature_importance: boolean;
  description: string;
  hyperparameters: HyperparamSpec[];
}

export interface TrainModelRequest {
  algorithm: string;
  max_depth?: number | null;
  min_samples_split?: number;
  min_samples_leaf?: number;
  criterion?: string;
  random_state?: number;
  n_estimators?: number;
  fit_intercept?: boolean;
  alpha?: number;
  extra_params?: Record<string, string | number | boolean | null>;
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
  predicted_label?: string | null;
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

export interface ClusterPoint2D {
  row_index: number;
  x: number;
  y: number;
  cluster: number;
}

export interface ClusterProfileItem {
  cluster: number;
  count: number;
  pct: number;
  feature_means: Record<string, number>;
}

export interface ObservationOption {
  dataset: "test" | "train";
  row_index: number;
  actual_price: number;
  predicted_price: number;
  actual_label?: string | null;
  predicted_label?: string | null;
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
  actual_label?: string | null;
  predicted_label?: string | null;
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
  task_type: TaskType;
  algorithm: string;
  algorithm_label: string;
  requires_scaling: boolean;
  hyperparameters: TrainModelRequest | null;
  training_duration_ms: number | null;
  training_samples: number;
  test_samples: number;
  tree_depth: number;
  node_count: number;
  leaf_count: number;
  n_estimators: number | null;
  intercept: number | null;
  primary_metric_name: string;
  primary_metric_value: number | null;
  train_primary_metric: number | null;
  train_r2: number | null;
  test_r2: number | null;
  test_rmse: number | null;
  test_mae: number | null;
  class_labels: string[];
  cluster_count: number | null;
  silhouette_score: number | null;
  davies_bouldin_score: number | null;
  inertia: number | null;
  pca_variance_explained: number[];
  pca_points: ClusterPoint2D[];
  cluster_profiles: ClusterProfileItem[];
  encoded_feature_names: string[];
  feature_importances: FeatureImportanceItem[];
  coefficients: CoefficientItem[];
  nodes: TreeNodeData[];
  sample_observations: ObservationOption[];
}
