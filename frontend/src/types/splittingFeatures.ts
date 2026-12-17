import type { ExperimentSession } from "./experiment";

export interface SplitConfigRequest {
  train_pct: number;
  test_pct: number;
  random_seed: number;
  shuffle: boolean;
}

export interface SplitTargetSummary {
  count: number;
  mean: number;
  median: number;
  std: number;
  min: number;
  max: number;
}

export interface SplitHistogramComparisonBin {
  bin_label: string;
  train_count: number;
  test_count: number;
}

export interface SplitLocationDistribution {
  location: string;
  train_count: number;
  test_count: number;
}

export interface TransformationColumnInfo {
  source_column: string;
  kind: "numeric" | "categorical";
  imputer_strategy: string;
  learned_fill_value: string | number | null;
  encoder: string;
  output_columns: string[];
}

export interface PreprocessingPreviewRow {
  row_index: number;
  original: Record<string, string | number | null>;
  encoded: Record<string, number>;
}

export interface SplitPreprocessingResponse {
  session: ExperimentSession;
  configured: boolean;
  config: SplitConfigRequest;
  total_rows_before_split: number;
  dropped_missing_target_rows: number;
  total_usable_rows: number;
  train_rows: number;
  test_rows: number;
  train_pct_actual: number;
  test_pct_actual: number;
  numeric_features: string[];
  categorical_features: string[];
  encoded_feature_names: string[];
  scaling_explanation: string;
  leakage_guard_note: string;
  train_target_summary: SplitTargetSummary;
  test_target_summary: SplitTargetSummary;
  target_distribution: SplitHistogramComparisonBin[];
  location_distribution: SplitLocationDistribution[];
  transformations: TransformationColumnInfo[];
  preview_rows: PreprocessingPreviewRow[];
}

export type DerivedFeatureName =
  | "area_per_bedroom"
  | "bathrooms_per_bedroom"
  | "property_age_group"
  | "distance_category";

export interface DerivedFeatureCatalogItem {
  name: DerivedFeatureName;
  label: string;
  kind: "numeric" | "categorical";
  formula: string;
  description: string;
  source_columns: string[];
  guard_rule: string;
  is_active: boolean;
}

export interface FeaturePreviewSample {
  row_index: number;
  inputs: Record<string, string | number | null>;
  derived_value: string | number | null;
}

export interface FeaturePreviewResponse {
  session_id: string;
  feature: DerivedFeatureCatalogItem;
  valid_count: number;
  guarded_count: number;
  total_train_rows: number;
  numeric_summary: Record<string, number> | null;
  correlation_with_price: number | null;
  category_counts: { category: string; count: number; avg_price: number }[] | null;
  samples: FeaturePreviewSample[];
}

export interface FeatureEngineeringStateResponse {
  session: ExperimentSession;
  base_features: string[];
  active_derived_features: DerivedFeatureName[];
  catalog: DerivedFeatureCatalogItem[];
  encoded_feature_names: string[];
  encoded_feature_count: number;
  train_shape: [number, number];
  test_shape: [number, number];
  preview_rows: PreprocessingPreviewRow[];
}

