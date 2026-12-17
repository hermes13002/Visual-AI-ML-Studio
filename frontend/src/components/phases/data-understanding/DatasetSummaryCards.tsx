import type { DatasetProfile } from "../../../types/profiling";

interface DatasetSummaryCardsProps {
  profile: DatasetProfile;
}

export function DatasetSummaryCards({ profile }: DatasetSummaryCardsProps) {
  const items = [
    {
      label: "Observations",
      value: profile.total_rows.toLocaleString(),
      subtext: `${profile.memory_kb.toFixed(1)} KB · seed ${profile.random_seed}`,
      accent: "text-lab-text",
    },
    {
      label: "Columns",
      value: String(profile.total_columns),
      subtext: `${profile.numeric_column_count} numeric, ${profile.categorical_column_count} categorical`,
      accent: "text-lab-text",
    },
    {
      label: "Missing cells",
      value: String(profile.missing_cells),
      subtext: `${profile.missing_cell_pct}% (${profile.rows_with_missing} rows)`,
      accent: profile.missing_cells > 0 ? "text-lab-amber" : "text-lab-emerald",
    },
    {
      label: "Duplicates",
      value: String(profile.duplicate_rows),
      subtext:
        profile.duplicate_rows > 0
          ? `${((profile.duplicate_rows / profile.total_rows) * 100).toFixed(1)}% exact copies`
          : "None detected",
      accent: profile.duplicate_rows > 0 ? "text-lab-rose" : "text-lab-emerald",
    },
    {
      label: "Anomalies / labels",
      value: `${profile.anomaly_rows} / ${profile.inconsistent_label_rows}`,
      subtext: "Out-of-bounds / label drift",
      accent:
        profile.anomaly_rows > 0 || profile.inconsistent_label_rows > 0
          ? "text-lab-amber"
          : "text-lab-emerald",
    },
  ];

  return (
    <div className="grid grid-cols-2 divide-y divide-lab-border overflow-hidden rounded-lg border border-lab-border bg-lab-surface sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3.5">
          <div className="text-[11px] font-medium text-lab-dim">{item.label}</div>
          <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${item.accent}`}>
            {item.value}
          </div>
          <div className="mt-0.5 text-[11px] text-lab-muted">{item.subtext}</div>
        </div>
      ))}
    </div>
  );
}
