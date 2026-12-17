import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle, BarChart3, PieChart } from "lucide-react";
import type { DatasetProfile } from "../../../types/profiling";

interface ProfilingChartsPanelProps {
  profile: DatasetProfile;
  onSelectColumn: (colName: string) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0f1522",
  border: "1px solid #2b3a57",
  borderRadius: "6px",
  fontSize: "11px",
  color: "#edf2f7",
};

const BAR_CURSOR = { fill: "rgba(34, 211, 238, 0.08)" };

export function ProfilingChartsPanel({ profile, onSelectColumn }: ProfilingChartsPanelProps) {
  const numericColumns = profile.columns.filter((c) => c.inferred_kind === "numeric");
  const categoricalColumn = profile.columns.find((c) => c.inferred_kind === "categorical");

  const [activeHistCol, setActiveHistCol] = useState<string>(
    numericColumns.find((c) => c.name === "price")?.name ?? numericColumns[0]?.name ?? "",
  );

  const selectedNumeric =
    numericColumns.find((c) => c.name === activeHistCol) ?? numericColumns[0];

  const missingData = profile.missing_by_column.map((item) => ({
    column: item.column,
    missing_count: item.missing_count,
    missing_pct: item.missing_pct,
  }));

  const categoricalData =
    categoricalColumn?.categorical_summary?.frequencies.slice(0, 12) ?? [];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Missing-Value Visualisation */}
      <section className="rounded-lg border border-lab-border bg-lab-surface p-4 xl:col-span-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-lab-amber" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
              Missing Values by Column
            </h3>
          </div>
          <span className="font-mono text-[11px] text-lab-dim tabular-nums">
            {profile.missing_cells} total NULLs
          </span>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={missingData}
              layout="vertical"
              margin={{ top: 4, right: 18, left: 10, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" horizontal={false} />
              <XAxis
                type="number"
                stroke="#64748b"
                tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
              />
              <YAxis
                type="category"
                dataKey="column"
                width={118}
                stroke="#64748b"
                tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                cursor={BAR_CURSOR}
                formatter={(value: number, _name: string, props: { payload?: { missing_pct: number } }) => [
                  `${value} rows (${props.payload?.missing_pct ?? 0}%)`,
                  "Missing",
                ]}
              />
              <Bar
                dataKey="missing_count"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(entry) => {
                  if (entry?.column) onSelectColumn(String(entry.column));
                }}
              >
                {missingData.map((entry) => (
                  <Cell
                    key={entry.column}
                    fill={entry.missing_count > 0 ? "#fbbf24" : "#334155"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Numerical Distribution Profiling Chart */}
      <section className="rounded-lg border border-lab-border bg-lab-surface p-4 xl:col-span-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
              Numeric Distribution Profile
            </h3>
          </div>

          <div className="flex flex-wrap gap-1">
            {numericColumns.map((col) => (
              <button
                key={col.name}
                type="button"
                onClick={() => {
                  setActiveHistCol(col.name);
                  onSelectColumn(col.name);
                }}
                className={`rounded px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  selectedNumeric?.name === col.name
                    ? "border border-lab-cyan/40 bg-lab-cyan/15 text-lab-cyan"
                    : "border border-lab-border bg-lab-elevated text-lab-muted hover:text-lab-text"
                }`}
              >
                {col.name}
              </button>
            ))}
          </div>
        </div>

        {selectedNumeric?.numerical_summary && (
          <>
            <div className="mb-2 flex flex-wrap gap-4 font-mono text-[11px] text-lab-muted tabular-nums">
              <span>
                Mean:{" "}
                <strong className="text-lab-text">
                  {selectedNumeric.numerical_summary.mean.toLocaleString()}
                </strong>
              </span>
              <span>
                Median:{" "}
                <strong className="text-lab-cyan">
                  {selectedNumeric.numerical_summary.median.toLocaleString()}
                </strong>
              </span>
              <span>
                Std:{" "}
                <strong className="text-lab-text">
                  {selectedNumeric.numerical_summary.std.toLocaleString()}
                </strong>
              </span>
              <span>
                IQR Outliers:{" "}
                <strong
                  className={
                    selectedNumeric.numerical_summary.outlier_count_iqr > 0
                      ? "text-lab-amber"
                      : "text-lab-emerald"
                  }
                >
                  {selectedNumeric.numerical_summary.outlier_count_iqr}
                </strong>
              </span>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={selectedNumeric.numerical_summary.histogram}
                  margin={{ top: 6, right: 8, left: -12, bottom: 24 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                  <XAxis
                    dataKey="bin_label"
                    stroke="#64748b"
                    interval={0}
                    angle={-28}
                    textAnchor="end"
                    height={46}
                    tick={{ fill: "#94a3b8", fontSize: 9, fontFamily: "JetBrains Mono" }}
                  />
                  <YAxis
                    stroke="#64748b"
                    tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={BAR_CURSOR}
                    formatter={(value: number) => [`${value} records`, "Count"]}
                  />
                  <Bar
                    dataKey="count"
                    fill={selectedNumeric.role === "target" ? "#818cf8" : "#22d3ee"}
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </section>

      {/* Categorical Frequency Profiling Chart */}
      {categoricalColumn?.categorical_summary && (
        <section className="rounded-lg border border-lab-border bg-lab-surface p-4 xl:col-span-12">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PieChart className="h-4 w-4 text-lab-violet" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
                Categorical Frequency Breakdown: <code className="text-lab-cyan">{categoricalColumn.name}</code>
              </h3>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px]">
              <span className="flex items-center gap-1.5 text-lab-muted">
                <span className="h-2 w-2 rounded-sm bg-lab-cyan" />
                Canonical ({categoricalColumn.categorical_summary.canonical_categories.length})
              </span>
              <span className="flex items-center gap-1.5 text-lab-amber">
                <span className="h-2 w-2 rounded-sm bg-lab-amber" />
                Inconsistent labels ({categoricalColumn.categorical_summary.inconsistent_count} rows)
              </span>
            </div>
          </div>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoricalData}
                margin={{ top: 6, right: 12, left: -12, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b42" vertical={false} />
                <XAxis
                  dataKey="value"
                  stroke="#64748b"
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={42}
                  tick={{ fill: "#cbd5e1", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <YAxis
                  stroke="#64748b"
                  tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "JetBrains Mono" }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={BAR_CURSOR}
                  formatter={(
                    value: number,
                    _name: string,
                    props: { payload?: { pct: number; is_canonical: boolean } },
                  ) => [
                    `${value} rows (${props.payload?.pct ?? 0}%) · ${
                      props.payload?.is_canonical ? "Canonical" : "Inconsistent label"
                    }`,
                    "Frequency",
                  ]}
                />
                <Bar
                  dataKey="count"
                  radius={[3, 3, 0, 0]}
                  cursor="pointer"
                  onClick={() => onSelectColumn(categoricalColumn.name)}
                >
                  {categoricalData.map((entry) => (
                    <Cell
                      key={entry.value}
                      fill={entry.is_canonical ? "#22d3ee" : "#fbbf24"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}

