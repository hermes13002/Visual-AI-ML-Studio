import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Database, Layers, Table2 } from "lucide-react";
import { fetchRawDatasetPreview } from "../../api/experiments";
import { ErrorState, LoadingState } from "../ui/StateFeedback";
import { StatusBadge } from "../ui/StatusBadge";

interface FoundationDataViewProps {
  sessionId: string;
}

type RawRow = Record<string, string | number | null>;

const columnHelper = createColumnHelper<RawRow>();

export function FoundationDataView({ sessionId }: FoundationDataViewProps) {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["raw-dataset-preview", sessionId],
    queryFn: () => fetchRawDatasetPreview(sessionId, 20),
  });

  const columns = useMemo(() => {
    if (!data) return [];
    return data.columns.map((col) =>
      columnHelper.accessor((row) => row[col.name], {
        id: col.name,
        header: () => (
          <div className="flex items-center gap-1.5">
            <span>{col.name}</span>
            {col.role === "target" && (
              <span className="rounded bg-lab-violet/20 px-1 py-0.5 text-[9px] uppercase text-lab-violet">
                target
              </span>
            )}
          </div>
        ),
        cell: (info) => {
          const val = info.getValue();
          if (val === null || val === undefined) {
            return (
              <span className="rounded border border-lab-amber/30 bg-lab-amber/10 px-1.5 py-0.5 font-mono text-[10px] text-lab-amber">
                NULL
              </span>
            );
          }
          if (col.name === "price" && typeof val === "number") {
            return (
              <span className="font-mono text-lab-cyan tabular-nums">
                ${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}
              </span>
            );
          }
          return <span className="font-mono tabular-nums">{String(val)}</span>;
        },
      }),
    );
  }, [data]);

  const table = useReactTable({
    data: data?.preview_rows ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  if (isLoading) {
    return <LoadingState label="Fetching live synthetic dataset from FastAPI backend..." />;
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Failed to load raw dataset"
        message={error instanceof Error ? error.message : "Unknown backend error"}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-lab-border bg-lab-surface p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-lab-cyan">PHASE 01</span>
            <StatusBadge tone="cyan">FOUNDATION ACTIVE</StatusBadge>
          </div>
          <h2 className="mt-1.5 text-lg font-semibold text-lab-text">Data Understanding</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-lab-muted">
            Live inspection of the deterministically generated synthetic housing dataset (seed=
            {data.random_seed}). Full Phase 1 visualisations (schema diagnostics, missingness
            charts, anomaly highlights, and completion workflow) will be expanded in the next
            milestone.
          </p>
        </div>
        <StatusBadge tone="amber">Synthetic Data · Not Real Market Prices</StatusBadge>
      </div>

      {/* Schema Overview Cards */}
      <section className="rounded-lg border border-lab-border bg-lab-surface">
        <div className="flex items-center justify-between border-b border-lab-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-lab-violet" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
              Schema Summary ({data.total_columns} Columns)
            </h3>
          </div>
          <span className="font-mono text-[11px] text-lab-dim tabular-nums">
            {data.total_rows} rows · {data.missing_cells} missing cells · {data.duplicate_rows}{" "}
            exact duplicates
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-lab-border bg-lab-elevated/50 font-mono text-[11px] text-lab-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Column</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Dtype</th>
                <th className="px-4 py-2.5 text-right font-medium">Non-Null</th>
                <th className="px-4 py-2.5 text-right font-medium">Missing</th>
                <th className="px-4 py-2.5 text-right font-medium">Unique</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lab-border/70">
              {data.columns.map((col) => (
                <tr key={col.name} className="hover:bg-lab-elevated/30">
                  <td className="px-4 py-2 font-mono font-medium text-lab-text">{col.name}</td>
                  <td className="px-4 py-2">
                    <StatusBadge tone={col.role === "target" ? "violet" : "slate"}>
                      {col.role}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-2 font-mono text-lab-muted">{col.dtype}</td>
                  <td className="px-4 py-2 text-right font-mono text-lab-text tabular-nums">
                    {col.non_null_count}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums">
                    <span className={col.missing_count > 0 ? "text-lab-amber" : "text-lab-dim"}>
                      {col.missing_count} ({col.missing_pct}%)
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-lab-muted tabular-nums">
                    {col.unique_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live TanStack Table Preview */}
      <section className="rounded-lg border border-lab-border bg-lab-surface">
        <div className="flex items-center justify-between border-b border-lab-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-lab-cyan" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-lab-text">
              Raw Dataset Sample (First {data.preview_rows.length} of {data.total_rows} Records)
            </h3>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-lab-dim">
            <Database className="h-3.5 w-3.5" />
            Live backend response
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-lab-border bg-lab-elevated/50 font-mono text-[11px] text-lab-muted">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  <th className="px-3 py-2.5 font-medium text-lab-dim">#</th>
                  {headerGroup.headers.map((header) => (
                    <th key={header.id} className="whitespace-nowrap px-3 py-2.5 font-medium">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-lab-border/70">
              {table.getRowModel().rows.map((row, idx) => (
                <tr key={row.id} className="hover:bg-lab-elevated/35">
                  <td className="px-3 py-2 font-mono text-[11px] text-lab-dim tabular-nums">
                    {idx + 1}
                  </td>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="whitespace-nowrap px-3 py-2 text-lab-text">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

