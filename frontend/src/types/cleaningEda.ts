import type { ExperimentSession } from "./experiment";
import type { DatasetProfile, HistogramBin } from "./profiling";

export type CleaningOperationType =
  | "remove_missing_rows"
  | "impute_mean"
  | "impute_median"
  | "impute_mode"
  | "remove_duplicates"
  | "remove_domain_anomalies"
  | "handle_outliers"
  | "fix_dtypes"
  | "standardize_categories";

export interface CleaningOperationRequest {
  operation: CleaningOperationType;
  column?: string | null;
  outlier_strategy?: "remove" | "cap";
  iqr_multiplier?: number;
}

export interface CleaningHistoryEntry {
  id: string;
  timestamp: string;
  operation: CleaningOperationType;
  column: string | null;
  rows_before: number;
  rows_after: number;
  missing_before: number;
  missing_after: number;
  affected_count: number;
  summary: string;
  why_it_matters: string;
}

export interface CleaningStateResponse {
  session: ExperimentSession;
  profile: DatasetProfile;
  history: CleaningHistoryEntry[];
  can_undo: boolean;
  last_operation_summary: string | null;
}

export interface OutlierRowSample {
  row_index: number;
  value: number;
  reason: "below_lower_fence" | "above_upper_fence";
  record: Record<string, string | number | null>;
}

export interface OutlierInspectionResponse {
  session_id: string;
  column: string;
  iqr_multiplier: number;
  q1: number;
  q3: number;
  iqr: number;
  lower_fence: number;
  upper_fence: number;
  outlier_count: number;
  outlier_pct: number;
  outliers: OutlierRowSample[];
}

export interface BedroomFrequencyPoint {
  bedrooms: string;
  count: number;
  avg_price: number;
}

export interface ScatterPoint {
  x: number;
  y: number;
  label: string | null;
}

export interface CorrelationPair {
  feature_a: string;
  feature_b: string;
  correlation: number;
}

export interface CorrelationMatrixData {
  columns: string[];
  matrix: number[][];
  top_target_correlations: CorrelationPair[];
}

export interface LocationPriceStat {
  location: string;
  count: number;
  mean_price: number;
  median_price: number;
  min_price: number;
  q25_price: number;
  q75_price: number;
  max_price: number;
}

export interface BoxPlotStat {
  column: string;
  count: number;
  min: number;
  whisker_low: number;
  q25: number;
  median: number;
  q75: number;
  whisker_high: number;
  max: number;
  mean: number;
  iqr: number;
  outlier_count: number;
}

export interface InsightCard {
  what_happened: string;
  why_it_matters: string;
  what_to_understand: string;
}

export interface EdaOverviewResponse {
  session_id: string;
  dataset_stage: string;
  row_count: number;
  price_histogram: HistogramBin[];
  area_histogram: HistogramBin[];
  bedroom_frequency: BedroomFrequencyPoint[];
  area_vs_price_scatter: ScatterPoint[];
  area_price_correlation: number;
  correlation_matrix: CorrelationMatrixData;
  price_by_location: LocationPriceStat[];
  numerical_box_plots: BoxPlotStat[];
  insight: InsightCard;
}

export type AnalysisType = "summary_stats" | "distribution" | "bivariate" | "correlation";
export type ChartType = "histogram" | "bar" | "scatter" | "none";

export interface AnalysisBuilderRequest {
  column: string;
  analysis_type: AnalysisType;
  second_column?: string | null;
  chart_type: ChartType;
}

export interface DescriptiveStats {
  column: string;
  kind: "numeric" | "categorical";
  count: number;
  missing: number;
  unique: number;
  mean: number | null;
  median: number | null;
  mode: string | number | null;
  variance: number | null;
  std: number | null;
  min: number | null;
  max: number | null;
  q25: number | null;
  q75: number | null;
  iqr: number | null;
}

export interface CorrelationResult {
  column_a: string;
  column_b: string;
  sample_count: number;
  pearson_r: number;
  r_squared: number;
  spearman_rho: number;
  covariance: number;
  interpretation: string;
}

export interface BarChartPoint {
  label: string;
  value: number;
  count: number;
}

export interface AnalysisBuilderResponse {
  session_id: string;
  column: string;
  second_column: string | null;
  analysis_type: string;
  chart_type: string;
  primary_stats: DescriptiveStats;
  secondary_stats: DescriptiveStats | null;
  correlation: CorrelationResult | null;
  histogram: HistogramBin[] | null;
  bar_data: BarChartPoint[] | null;
  scatter_data: ScatterPoint[] | null;
  summary_note: string;
}

