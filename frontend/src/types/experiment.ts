export type TaskType = "regression" | "classification" | "clustering";

export type PhaseId =
  | "data_understanding"
  | "data_cleaning"
  | "eda"
  | "splitting_preprocessing"
  | "feature_engineering"
  | "model_training"
  | "evaluation_tuning"
  | "live_inference";

export type PhaseStatus = "locked" | "available" | "completed";

export interface PhaseState {
  id: PhaseId;
  index: number;
  title: string;
  short_description: string;
  status: PhaseStatus;
  implemented: boolean;
}

export interface DatasetDescriptor {
  name: string;
  is_synthetic: boolean;
  disclaimer: string;
  record_count: number;
  feature_columns: string[];
  target_column: string | null;
  random_seed: number;
}

export interface ExperimentMetadata {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  ml_category: string;
  task_type: string;
  ml_task: TaskType;
  algorithm: string;
  algorithm_class: string;
  difficulty: string;
  estimated_minutes: number;
  dataset: DatasetDescriptor;
  workflow_highlights: string[];
}

export interface DatasetStatusSummary {
  stage: string;
  row_count: number;
  column_count: number;
  missing_cell_count: number;
  duplicate_row_count: number;
  anomaly_row_count: number;
  inconsistent_label_count: number;
  is_synthetic: boolean;
  random_seed: number;
}

export interface ModelStatusSummary {
  trained: boolean;
  algorithm: string;
  task_type: TaskType;
  primary_metric_name: string;
  primary_metric_value: number | null;
  train_r2: number | null;
  test_r2: number | null;
  test_rmse: number | null;
  tree_depth: number | null;
  leaf_count: number | null;
}

export interface SessionEvent {
  timestamp: string;
  phase_id: PhaseId | null;
  event_type: string;
  message: string;
  invalidated_phases: PhaseId[];
}

export interface ExperimentSession {
  session_id: string;
  experiment_code: string;
  experiment: ExperimentMetadata;
  task_type: TaskType;
  target_column: string | null;
  ignored_columns: string[];
  available_columns: string[];
  is_custom_csv: boolean;
  created_at: string;
  updated_at: string;
  current_phase: PhaseId;
  phases: PhaseState[];
  dataset_status: DatasetStatusSummary;
  model_status: ModelStatusSummary;
  recent_events: SessionEvent[];
}

export interface CreateCsvSessionRequest {
  filename: string;
  csv_content: string;
  title?: string;
  task_type?: TaskType;
  target_column?: string | null;
}

export interface UpdateSessionConfigRequest {
  task_type: TaskType;
  target_column?: string | null;
  ignored_columns?: string[];
}

export interface ColumnOverview {
  name: string;
  dtype: string;
  non_null_count: number;
  missing_count: number;
  missing_pct: number;
  unique_count: number;
  role: "feature" | "target" | "ignored";
}

export interface RawDatasetPreview {
  session_id: string;
  is_synthetic: boolean;
  disclaimer: string;
  random_seed: number;
  total_rows: number;
  total_columns: number;
  duplicate_rows: number;
  missing_cells: number;
  columns: ColumnOverview[];
  preview_rows: Record<string, string | number | null>[];
}

export interface ApiErrorBody {
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  detail?: string;
}
