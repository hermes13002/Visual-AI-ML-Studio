export interface HistogramBin {
  bin_label: string;
  bin_start: number;
  bin_end: number;
  count: number;
}

export interface NumericalSummary {
  count: number;
  mean: number;
  std: number;
  min: number;
  q25: number;
  median: number;
  q75: number;
  max: number;
  iqr: number;
  skewness: number;
  outlier_count_iqr: number;
  negative_count: number;
  histogram: HistogramBin[];
}

export interface CategoryFrequency {
  value: string;
  count: number;
  pct: number;
  is_canonical: boolean;
}

export interface CategoricalSummary {
  count: number;
  unique_count: number;
  top_value: string | null;
  top_freq: intOrNumber;
  canonical_categories: string[];
  inconsistent_count: number;
  frequencies: CategoryFrequency[];
}

type intOrNumber = number;

export interface ColumnProfile {
  name: string;
  role: "feature" | "target";
  dtype: string;
  inferred_kind: "numeric" | "categorical";
  description: string;
  non_null_count: number;
  missing_count: number;
  missing_pct: number;
  unique_count: number;
  sample_values: (string | number)[];
  quality_notes: string[];
  numerical_summary: NumericalSummary | null;
  categorical_summary: CategoricalSummary | null;
}

export interface MissingValueStat {
  column: string;
  missing_count: number;
  missing_pct: number;
  non_null_count: number;
}

export interface DatasetProfile {
  session_id: string;
  dataset_stage: string;
  is_synthetic: boolean;
  disclaimer: string;
  random_seed: number;
  total_rows: number;
  total_columns: number;
  numeric_column_count: number;
  categorical_column_count: number;
  missing_cells: number;
  missing_cell_pct: number;
  rows_with_missing: number;
  duplicate_rows: number;
  anomaly_rows: number;
  inconsistent_label_rows: number;
  memory_kb: number;
  missing_by_column: MissingValueStat[];
  columns: ColumnProfile[];
}

export type QualityFilter =
  | "all"
  | "missing"
  | "duplicates"
  | "anomalies"
  | "inconsistent_labels";

export interface RowQualityFlags {
  has_missing: boolean;
  is_duplicate: boolean;
  is_anomaly: boolean;
  has_inconsistent_label: boolean;
}

export interface DatasetPreviewRow {
  row_index: number;
  values: Record<string, string | number | null>;
  flags: RowQualityFlags;
}

export interface DatasetPreviewResponse {
  session_id: string;
  dataset_stage: string;
  is_synthetic: boolean;
  disclaimer: string;
  random_seed: number;
  total_rows: number;
  filtered_rows: number;
  page: number;
  page_size: number;
  total_pages: intOrNumber;
  sort_by: string | null;
  sort_dir: "asc" | "desc";
  search: string;
  quality_filter: QualityFilter;
  columns: string[];
  rows: DatasetPreviewRow[];
}

export interface DatasetPreviewQueryParams {
  page: number;
  pageSize: number;
  sortBy: string | null;
  sortDir: "asc" | "desc";
  search: string;
  qualityFilter: QualityFilter;
}

