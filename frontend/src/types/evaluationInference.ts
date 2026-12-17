import type { ExperimentSession, TaskType } from "./experiment";
import type {
  ClusterPoint2D,
  ClusterProfileItem,
  DecisionPathStep,
  FeatureImportanceItem,
  TrainModelRequest,
  TreeNodeData,
} from "./modelTraining";
import type { HistogramBin } from "./profiling";

export interface RegressionMetricSet {
  mae: number;
  mse: number;
  rmse: number;
  r2: number;
}

export interface ClassificationMetricSet {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc: number | null;
}

export interface ConfusionMatrixData {
  labels: string[];
  matrix: number[][];
}

export interface RocPoint {
  fpr: number;
  tpr: number;
}

export interface ClusteringMetricSet {
  silhouette: number | null;
  davies_bouldin: number | null;
  inertia: number | null;
  n_clusters: number;
  noise_count: number;
}

export interface ActualPredictedPoint {
  row_index: number;
  actual: number;
  predicted: number;
  residual: number;
  abs_error: number;
}

export interface SavedComparisonRun {
  run_id: string;
  label: string;
  task_type: TaskType;
  algorithm: string;
  algorithm_label: string;
  created_at: string;
  parameters: TrainModelRequest;
  primary_metric_name: string;
  train_primary_metric: number;
  test_primary_metric: number;
  train_metrics: RegressionMetricSet;
  test_metrics: RegressionMetricSet;
  tree_depth: number;
  node_count: number;
  leaf_count: number;
  training_duration_ms: number;
  is_active: boolean;
}

export interface CompareConfigRequest {
  label?: string | null;
  parameters: TrainModelRequest;
  activate?: boolean;
}

export interface EvaluationOverviewResponse {
  session: ExperimentSession;
  trained: boolean;
  task_type: TaskType;
  algorithm: string;
  algorithm_label: string;
  active_parameters: TrainModelRequest;
  train_metrics: RegressionMetricSet;
  test_metrics: RegressionMetricSet;
  r2_gap: number;
  fit_diagnosis: string;
  tree_depth: number;
  node_count: number;
  leaf_count: number;
  actual_vs_predicted: ActualPredictedPoint[];
  residual_histogram: HistogramBin[];
  largest_errors: ActualPredictedPoint[];
  feature_importances: FeatureImportanceItem[];
  saved_runs: SavedComparisonRun[];
  classification_train_metrics: ClassificationMetricSet | null;
  classification_test_metrics: ClassificationMetricSet | null;
  confusion_matrix: ConfusionMatrixData | null;
  roc_curve: RocPoint[];
  clustering_metrics: ClusteringMetricSet | null;
  pca_points: ClusterPoint2D[];
  cluster_profiles: ClusterProfileItem[];
}

export interface LiveInferenceRequest {
  area_sqm: number;
  bedrooms: number;
  bathrooms: number;
  property_age: number;
  location: string;
  distance_to_city_centre: number;
}

export interface FeatureInputField {
  name: string;
  kind: "integer" | "numeric" | "categorical";
  min: number | null;
  max: number | null;
  default: string | number | null;
  step: number | null;
  options: string[];
}

export interface InferenceSchemaResponse {
  session_id: string;
  task_type: TaskType;
  target_column: string | null;
  algorithm: string;
  algorithm_label: string;
  fields: FeatureInputField[];
}

export interface LinearContributionItem {
  feature: string;
  value: number;
  coefficient: number;
  contribution: number;
}

export interface ClassProbabilityItem {
  label: string;
  probability: number;
}

export interface CentroidDistanceItem {
  cluster: number;
  distance: number;
}

export interface LiveInferenceResponse {
  session: ExperimentSession;
  task_type: TaskType;
  algorithm: string;
  algorithm_label: string;
  predicted_price: number;
  predicted_label: string | null;
  class_probabilities: ClassProbabilityItem[];
  assigned_cluster: number | null;
  centroid_distances: CentroidDistanceItem[];
  input_features: Record<string, string | number | null>;
  derived_features_computed: Record<string, string | number | null>;
  final_leaf_node_id: number | null;
  leaf_prediction: number | null;
  leaf_samples: number | null;
  leaf_impurity: number | null;
  node_ids: number[];
  steps: DecisionPathStep[];
  tree_nodes: TreeNodeData[];
  linear_intercept: number | null;
  linear_contributions: LinearContributionItem[];
  forest_tree_count: number | null;
  forest_prediction_std: number | null;
  forest_prediction_min: number | null;
  forest_prediction_max: number | null;
}
