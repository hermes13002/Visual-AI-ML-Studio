import type { ExperimentSession } from "./experiment";
import type {
  AlgorithmType,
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
  algorithm: AlgorithmType;
  algorithm_label: string;
  created_at: string;
  parameters: TrainModelRequest;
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
  algorithm: AlgorithmType;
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
}

export interface LiveInferenceRequest {
  area_sqm: number;
  bedrooms: number;
  bathrooms: number;
  property_age: number;
  location: string;
  distance_to_city_centre: number;
}

export interface LinearContributionItem {
  feature: string;
  value: number;
  coefficient: number;
  contribution: number;
}

export interface LiveInferenceResponse {
  session: ExperimentSession;
  algorithm: AlgorithmType;
  algorithm_label: string;
  predicted_price: number;
  input_features: Record<string, string | number>;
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
