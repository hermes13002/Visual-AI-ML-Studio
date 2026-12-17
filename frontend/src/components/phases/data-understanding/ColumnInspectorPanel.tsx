import { AlertTriangle, Hash, SearchCode, Type } from "lucide-react";
import type { ColumnProfile } from "../../../types/profiling";
import { StatusBadge } from "../../ui/StatusBadge";

interface ColumnInspectorPanelProps {
  columns: ColumnProfile[];
  selectedColumnName: string;
  onSelectColumn: (colName: string) => void;
}

export function ColumnInspectorPanel({
  columns,
  selectedColumnName,
  onSelectColumn,
}: ColumnInspectorPanelProps) {
  const selected = columns.find((c) => c.name === selectedColumnName) ?? columns[0];

  if (!selected) return null;

  return (
    <section className="rounded-lg border border-lab-border bg-lab-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lab-border px-4 py-3">
        <div className="flex items-center gap-2">
          <SearchCode className="h-4 w-4 text-lab-cyan" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
            Column Selection &amp; Inspector
          </h3>
        </div>
        <span className="font-mono text-[11px] text-lab-dim">
          Click any column to inspect backend profile
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Column Selector with Data Type Indicators */}
        <div className="divide-y divide-lab-border/60 border-b border-lab-border lg:col-span-4 lg:border-b-0 lg:border-r">
          {columns.map((col) => {
            const isSelected = col.name === selected.name;
            const isNumeric = col.inferred_kind === "numeric";
            return (
              <button
                key={col.name}
                type="button"
                onClick={() => onSelectColumn(col.name)}
                className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${
                  isSelected
                    ? "bg-lab-cyan/10 text-lab-text"
                    : "text-lab-muted hover:bg-lab-elevated/50 hover:text-lab-text"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${
                      isNumeric
                        ? "border-lab-cyan/30 bg-lab-cyan/10 text-lab-cyan"
                        : "border-lab-violet/30 bg-lab-violet/10 text-lab-violet"
                    }`}
                    title={isNumeric ? "Numeric column" : "Categorical column"}
                  >
                    {isNumeric ? <Hash className="h-3 w-3" /> : <Type className="h-3 w-3" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-medium">{col.name}</span>
                      {col.role === "target" && (
                        <span className="rounded bg-lab-violet/20 px-1 py-0.5 font-mono text-[9px] uppercase text-lab-violet">
                          target
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-lab-dim">
                      {col.dtype} · {col.unique_count} unique
                    </div>
                  </div>
                </div>

                {col.missing_count > 0 ? (
                  <span className="shrink-0 rounded border border-lab-amber/30 bg-lab-amber/10 px-1.5 py-0.5 font-mono text-[10px] text-lab-amber tabular-nums">
                    {col.missing_count} NULL
                  </span>
                ) : (
                  <span className="shrink-0 font-mono text-[10px] text-lab-emerald">100%</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Detailed Column Inspection View */}
        <div className="space-y-4 p-5 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-mono text-base font-semibold text-lab-text">
                  {selected.name}
                </h4>
                <StatusBadge tone={selected.role === "target" ? "violet" : "cyan"}>
                  {selected.role.toUpperCase()}
                </StatusBadge>
                <StatusBadge tone="slate">
                  {selected.inferred_kind.toUpperCase()} ({selected.dtype})
                </StatusBadge>
              </div>
              <p className="mt-1 text-xs text-lab-muted">{selected.description}</p>
            </div>
          </div>

          {/* Core Completeness Metrics */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-md border border-lab-border bg-lab-bg/70 p-2.5">
              <div className="text-[10px] uppercase text-lab-dim">Non-Null</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-lab-text tabular-nums">
                {selected.non_null_count}
              </div>
            </div>
            <div className="rounded-md border border-lab-border bg-lab-bg/70 p-2.5">
              <div className="text-[10px] uppercase text-lab-dim">Missing</div>
              <div
                className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                  selected.missing_count > 0 ? "text-lab-amber" : "text-lab-emerald"
                }`}
              >
                {selected.missing_count} ({selected.missing_pct}%)
              </div>
            </div>
            <div className="rounded-md border border-lab-border bg-lab-bg/70 p-2.5">
              <div className="text-[10px] uppercase text-lab-dim">Unique Values</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-lab-cyan tabular-nums">
                {selected.unique_count}
              </div>
            </div>
            <div className="rounded-md border border-lab-border bg-lab-bg/70 p-2.5">
              <div className="text-[10px] uppercase text-lab-dim">Data Type</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-lab-text">
                {selected.dtype}
              </div>
            </div>
          </div>

          {/* Numerical Summary Grid */}
          {selected.numerical_summary && (
            <div>
              <h5 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-dim">
                Numerical Distribution Statistics
              </h5>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Min", selected.numerical_summary.min],
                  ["Q25", selected.numerical_summary.q25],
                  ["Median", selected.numerical_summary.median],
                  ["Q75", selected.numerical_summary.q75],
                  ["Max", selected.numerical_summary.max],
                  ["Mean", selected.numerical_summary.mean],
                  ["Std Dev", selected.numerical_summary.std],
                  ["Skewness", selected.numerical_summary.skewness],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="flex items-center justify-between rounded border border-lab-border/80 bg-lab-elevated/40 px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className="text-lab-dim">{label}</span>
                    <span className="text-lab-text tabular-nums">
                      {typeof val === "number" ? val.toLocaleString() : val}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Categorical Summary Table */}
          {selected.categorical_summary && (
            <div>
              <h5 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-dim">
                Category Frequencies ({selected.categorical_summary.unique_count} Observed Labels)
              </h5>
              <div className="max-h-44 overflow-y-auto rounded-md border border-lab-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-lab-border bg-lab-elevated font-mono text-[10px] text-lab-muted">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Raw Label</th>
                      <th className="px-3 py-1.5 font-medium">Status</th>
                      <th className="px-3 py-1.5 text-right font-medium">Count</th>
                      <th className="px-3 py-1.5 text-right font-medium">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-lab-border/60 font-mono text-[11px]">
                    {selected.categorical_summary.frequencies.map((freq) => (
                      <tr key={freq.value} className="hover:bg-lab-elevated/30">
                        <td className="px-3 py-1.5 text-lab-text">
                          &ldquo;{freq.value}&rdquo;
                        </td>
                        <td className="px-3 py-1.5">
                          <StatusBadge tone={freq.is_canonical ? "cyan" : "amber"}>
                            {freq.is_canonical ? "canonical" : "inconsistent"}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-1.5 text-right text-lab-text tabular-nums">
                          {freq.count}
                        </td>
                        <td className="px-3 py-1.5 text-right text-lab-muted tabular-nums">
                          {freq.pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Quality Notes */}
          {selected.quality_notes.length > 0 && (
            <div className="rounded-md border border-lab-amber/25 bg-lab-amber/5 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-lab-amber">
                <AlertTriangle className="h-3.5 w-3.5" />
                Detected Quality Diagnostics
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-lab-muted">
                {selected.quality_notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

