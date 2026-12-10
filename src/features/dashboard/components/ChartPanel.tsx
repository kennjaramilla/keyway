"use client";

import { BarChart3, Download, Table2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";

export type Bar = { label: string; value: number; display: string };
export type TableData = { columns: string[]; rows: { key: string; cells: (string | number)[] }[] };

/**
 * A titled chart (horizontal bars, or any `chart` node) with a text summary, a "Show table" / "Show chart" toggle
 * (the label says what pressing does, so there's no aria-pressed) and a CSV download of the table.
 * Every bar carries its value as text, so nothing depends on colour or length alone.
 */
export function ChartPanel({
  title,
  summary,
  bars = [],
  chart,
  table,
  tone = "primary",
  className,
}: {
  title: string;
  summary: string;
  bars?: Bar[];
  /** A custom visual; it should carry its values as text, like the bars do. */
  chart?: ReactNode;
  table: TableData;
  tone?: "primary" | "danger";
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const titleId = useId();
  const summaryId = useId();
  const max = Math.max(1, ...bars.map((bar) => bar.value));

  return (
    <Card aria-labelledby={titleId} className={cn("min-w-0", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle id={titleId}>{title}</CardTitle>
          <CardDescription id={summaryId}>{summary}</CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setAsTable(!asTable)}>
            {asTable ? <BarChart3 aria-hidden /> : <Table2 aria-hidden />}
            {asTable ? "Show chart" : "Show table"}
          </Button>
          <Tooltip content="Download CSV">
            <IconButton
              variant="secondary"
              size="sm"
              label={`Download ${title} as CSV`}
              icon={<Download />}
              onClick={() => {
                const rows = table.rows.map((row) => row.cells);
                downloadCsv(csvFileName(title), toCsv(table.columns, rows));
              }}
            />
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent>
        {asTable ? (
          // Focusable so keyboard users can scroll a wide table on small screens.
          <div
            role="region"
            aria-label={`${title} table`}
            tabIndex={0}
            className="overflow-x-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-ring"
          >
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">{title}</caption>
              <TableHeader>
                <TableRow>
                  {table.columns.map((column, index) => (
                    <TableHead
                      key={column}
                      className={cn(
                        "tracking-normal normal-case",
                        index > 0 ? "px-2 text-right last:pr-3" : "px-3",
                      )}
                    >
                      {column}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row) => (
                  <TableRow key={row.key}>
                    {row.cells.map((cell, index) =>
                      index === 0 ? (
                        <TableHead
                          key={index}
                          scope="row"
                          className="px-3 text-sm font-medium tracking-normal whitespace-nowrap text-fg normal-case"
                        >
                          {cell}
                        </TableHead>
                      ) : (
                        <TableCell key={index} className="px-2 text-right tabular-nums last:pr-3">
                          {cell}
                        </TableCell>
                      ),
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </table>
          </div>
        ) : (
          <figure aria-labelledby={titleId} aria-describedby={summaryId}>
            {chart ?? (
              <ul className="grid gap-3">
                {bars.map((bar) => (
                  <li
                    key={bar.label}
                    className="grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-3 text-sm"
                  >
                    <span className="truncate text-fg">{bar.label}</span>
                    <span aria-hidden className="h-6 rounded-sm bg-surface-muted">
                      <span
                        className={cn(
                          "block h-full rounded-sm",
                          tone === "danger" ? "bg-danger" : "bg-primary",
                        )}
                        style={{ width: `${(bar.value / max) * 100}%` }}
                      />
                    </span>
                    <span className="min-w-16 text-right font-medium text-fg tabular-nums">
                      {bar.display}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </figure>
        )}
      </CardContent>
    </Card>
  );
}
