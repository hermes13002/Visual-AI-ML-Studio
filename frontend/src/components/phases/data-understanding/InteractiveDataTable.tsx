import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Hash,
  Search,
  Type,
} from "lucide-react";
import { fetchDatasetPreview } from "../../../api/experiments";
import type {
  ColumnProfile,
  DatasetPreviewRow,
  QualityFilter,
} from "../../../types/profiling";
import { EmptyState, ErrorState, LoadingState } from "../../ui/StateFeedback";
import { StatusBadge } from "../../ui/StatusBadge";

interface InteractiveDataTableProps {
  sessionId: string;
  columnProfiles: ColumnProfile[];
  onInspectColumn: (colName: string) => void;
}

const QUALITY_FILTERS: { id: QualityFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "missing", label: "Missing" },
  { id: "duplicates", label: "Duplicates" },
  { id: "anomalies", label: "Anomalies" },
  { id: "inconsistent_labels", label: "Bad labels" },
];

const columnHelper = createColumnHelper<DatasetPreviewRow>();

function formatCompactEdge(value: number, colName: string): string {
  if (colName === "price") {
    if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
    return `$${Math.round(value / 1_000)}k`;
  }
  if (Math.abs(value) >= 100) return `${Math.round(value)}`;
  return `${Number(value.toFixed(1))}`;
}

/** Data Wrangler-style inline column header histogram / distinct summary. */
function ColumnHeaderSpark({
  col,
  onInspect,
}: {
  col: ColumnProfile;
  onInspect: () => void;
}) {
  if (col.numerical_summary && col.numerical_summary.histogram.length > 0) {
    const bins = col.numerical_summary.histogram;
    const maxCount = Math.max(1, ...bins.map((b) => b.count));
    const barColor = col.role === "target" ? "#818cf8" : "#38bdf8";

    return (
      <button
        type="button"
        onClick={onInspect}
        className="mt-2 block w-full text-left group/spark"
        title={`Inspect ${col.name} distribution & quartiles`}
      >
        <svg viewBox={`0 0 ${bins.length * 10} 34`} className="h-9 w-full">
          {bins.map((bin, idx) => {
            const h = Math.max(1.5, (bin.count / maxCount) * 30);
            return (
              <rect
                key={bin.bin_label}
                x={idx * 10 + 1}
                y={32 - h}
                width={7.5}
                height={h}
                rx={1}
                fill={barColor}
                fillOpacity={0.82}
                className="transition-opacity group-hover/spark:fill-opacity-100"
              />
            );
          })}
          <line x1={0} y1={33} x2={bins.length * 10} y2={33} stroke="#2b3a57" strokeWidth={1} />
        </svg>
        <div className="mt-0.5 flex justify-between font-mono text-[9px] text-lab-dim tabular-nums">
          <span>Min {formatCompactEdge(col.numerical_summary.min, col.name)}</span>
          <span>Max {formatCompactEdge(col.numerical_summary.max, col.name)}</span>
        </div>
      </button>
    );
  }

  // Categorical column header (Data Wrangler distinct-count style)
  const inconsistent = col.categorical_summary?.inconsistent_count ?? 0;
  return (
    <button
      type="button"
      onClick={onInspect}
      className="mt-2 flex h-[47px] w-full flex-col items-center justify-center rounded bg-lab-bg/60 px-2 transition-colors hover:bg-lab-elevated"
      title={`Inspect ${col.name} category frequencies`}
    >
      <span className="font-mono text-base font-semibold leading-none text-lab-cyan tabular-nums">
        {col.unique_count}
      </span>
      <span className="mt-1 font-mono text-[9px] text-lab-muted">
        {inconsistent > 0 ? (
          <span className="text-lab-amber">{inconsistent} inconsistent</span>
        ) : (
          "Distinct values"
        )}
      </span>
    </button>
  );
}

export function InteractiveDataTable({
  sessionId,
  columnProfiles,
  onInspectColumn,
}: InteractiveDataTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>("all");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showColumnMenu, setShowColumnMenu] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: [
      "dataset-preview",
      sessionId,
      page,
      pageSize,
      sortBy,
      sortDir,
      debouncedSearch,
      qualityFilter,
    ],
    queryFn: () =>
      fetchDatasetPreview(sessionId, {
        page,
        pageSize,
        sortBy,
        sortDir,
        search: debouncedSearch,
        qualityFilter,
      }),
    placeholderData: keepPreviousData,
  });

  const handleToggleSort = (colName: string) => {
    if (sortBy !== colName) {
      setSortBy(colName);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortBy(null);
      setSortDir("asc");
    }
    setPage(1);
  };

  const columns = useMemo(() => {
    return columnProfiles.map((col) =>
      columnHelper.accessor((row) => row.values[col.name], {
        id: col.name,
        header: () => {
          const isSorted = sortBy === col.name;
          const isNumeric = col.inferred_kind === "numeric";
          return (
            <div className="min-w-[148px] py-1">
              {/* Column Title & Sort */}
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => handleToggleSort(col.name)}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-lab-text transition-colors hover:text-lab-cyan"
                  title={`Sort by ${col.name}`}
                >
                  {isNumeric ? (
                    <Hash className="h-3 w-3 text-lab-cyan" />
                  ) : (
                    <Type className="h-3 w-3 text-lab-violet" />
                  )}
                  <span>{col.name}</span>
                  {col.role === "target" && (
                    <span className="rounded bg-lab-violet/20 px-1 text-[9px] font-normal text-lab-violet">
                      target
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleSort(col.name)}
                  className="text-lab-dim hover:text-lab-cyan"
                  aria-label={`Sort ${col.name}`}
                >
                  {isSorted ? (
                    sortDir === "asc" ? (
                      <ArrowUp className="h-3 w-3 text-lab-cyan" />
                    ) : (
                      <ArrowDown className="h-3 w-3 text-lab-cyan" />
                    )
                  ) : (
                    <ArrowUpDown className="h-3 w-3 opacity-40" />
                  )}
                </button>
              </div>

              {/* Missing & Distinct inline stats (Data Wrangler style) */}
              <div className="mt-1.5 space-y-0.5 font-mono text-[10px] font-normal tabular-nums">
                <div className="flex justify-between text-lab-dim">
                  <span>Missing:</span>
                  <span className={col.missing_count > 0 ? "text-lab-amber" : "text-lab-muted"}>
                    {col.missing_count} ({col.missing_pct}%)
                  </span>
                </div>
                <div className="flex justify-between text-lab-dim">
                  <span>Distinct:</span>
                  <span className="text-lab-muted">{col.unique_count}</span>
                </div>
              </div>

              {/* Inline Spark-Histogram / Distinct Summary */}
              <ColumnHeaderSpark col={col} onInspect={() => onInspectColumn(col.name)} />
            </div>
          );
        },
        cell: (info) => {
          const val = info.getValue();
          if (val === null || val === undefined) {
            return (
              <span className="rounded bg-lab-amber/15 px-1.5 py-0.5 font-mono text-[10px] text-lab-amber">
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
  }, [columnProfiles, sortBy, sortDir, onInspectColumn]);

  const table = useReactTable({
    data: data?.rows ?? [],
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    pageCount: data?.total_pages ?? 1,
  });

  return (
    <section className="overflow-hidden rounded-lg border border-lab-border bg-lab-surface">
      {/* Compact Data Wrangler Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lab-border bg-lab-elevated/40 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {QUALITY_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setQualityFilter(f.id);
                setPage(1);
              }}
              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                qualityFilter === f.id
                  ? "bg-lab-cyan/15 text-lab-cyan"
                  : "text-lab-muted hover:bg-lab-elevated hover:text-lab-text"
              }`}
            >
              {f.label}
            </button>
          ))}
          {data && (
            <span className="ml-2 font-mono text-[11px] text-lab-dim tabular-nums">
              {data.filtered_rows} of {data.total_rows} rows
            </span>
          )}
          {isFetching && (
            <span className="ml-1 font-mono text-[10px] text-lab-cyan">Updating...</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-lab-dim" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter rows..."
              className="w-44 rounded-md border border-lab-border bg-lab-bg py-1 pl-8 pr-2.5 text-xs text-lab-text placeholder:text-lab-dim focus:border-lab-cyan/60 focus:outline-none"
            />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnMenu((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-md border border-lab-borderStrong bg-lab-elevated px-2.5 py-1 text-xs font-medium text-lab-muted transition-colors hover:border-lab-cyan/50 hover:text-lab-text"
            >
              <Columns3 className="h-3.5 w-3.5" />
              Columns
            </button>

            {showColumnMenu && (
              <div className="absolute right-0 z-20 mt-1.5 w-52 rounded-md border border-lab-borderStrong bg-lab-elevated p-2 shadow-xl shadow-black/50">
                <div className="mb-1.5 px-1.5 text-[11px] font-medium text-lab-dim">
                  Visible columns
                </div>
                <div className="space-y-1">
                  {table.getAllLeafColumns().map((column) => (
                    <label
                      key={column.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-lab-text hover:bg-lab-surface"
                    >
                      <input
                        type="checkbox"
                        checked={column.getIsVisible()}
                        onChange={column.getToggleVisibilityHandler()}
                        className="rounded border-lab-borderStrong bg-lab-bg accent-cyan-400"
                      />
                      <span className="font-mono text-[11px]">{column.id}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Data Grid */}
      {isLoading ? (
        <div className="p-6">
          <LoadingState label="Querying paginated dataset from backend..." />
        </div>
      ) : isError ? (
        <div className="p-6">
          <ErrorState
            title="Failed to load dataset preview"
            message={error instanceof Error ? error.message : "Backend query failed"}
            onRetry={() => refetch()}
          />
        </div>
      ) : !data || data.rows.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No matching records"
            description="Adjust the search term or quality filter to view observations."
          />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-lab-border bg-lab-elevated">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    <th className="w-12 border-r border-lab-border/70 px-2.5 py-2 align-top font-mono text-[10px] font-medium text-lab-dim">
                      #
                    </th>
                    <th className="w-20 border-r border-lab-border/70 px-2.5 py-2 align-top font-mono text-[10px] font-medium text-lab-dim">
                      Flags
                    </th>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="border-r border-lab-border/60 px-3 py-2 align-top last:border-r-0"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-lab-border/60">
                {table.getRowModel().rows.map((row) => {
                  const flags = row.original.flags;
                  return (
                    <tr key={row.original.row_index} className="hover:bg-lab-elevated/40">
                      <td className="border-r border-lab-border/50 px-2.5 py-1.5 font-mono text-[11px] text-lab-dim tabular-nums">
                        {row.original.row_index}
                      </td>
                      <td className="whitespace-nowrap border-r border-lab-border/50 px-2.5 py-1.5">
                        <div className="flex items-center gap-1">
                          {flags.has_missing && <StatusBadge tone="amber">NULL</StatusBadge>}
                          {flags.is_duplicate && <StatusBadge tone="rose">DUP</StatusBadge>}
                          {flags.is_anomaly && <StatusBadge tone="rose">ANOM</StatusBadge>}
                          {flags.has_inconsistent_label && (
                            <StatusBadge tone="amber">LABEL</StatusBadge>
                          )}
                          {!flags.has_missing &&
                            !flags.is_duplicate &&
                            !flags.is_anomaly &&
                            !flags.has_inconsistent_label && (
                              <span className="font-mono text-[10px] text-lab-dim">—</span>
                            )}
                        </div>
                      </td>
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className="whitespace-nowrap border-r border-lab-border/40 px-3 py-1.5 text-lab-text last:border-r-0"
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-lab-border bg-lab-elevated/30 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 text-lab-muted">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-lab-borderStrong bg-lab-bg px-2 py-0.5 font-mono text-[11px] text-lab-text focus:border-lab-cyan/60 focus:outline-none"
              >
                {[10, 15, 25, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] text-lab-muted tabular-nums">
                Page {data.page} of {data.total_pages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center rounded border border-lab-borderStrong bg-lab-elevated p-1 text-lab-text transition-colors hover:border-lab-cyan/50 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.total_pages}
                  onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                  className="inline-flex items-center rounded border border-lab-borderStrong bg-lab-elevated p-1 text-lab-text transition-colors hover:border-lab-cyan/50 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
