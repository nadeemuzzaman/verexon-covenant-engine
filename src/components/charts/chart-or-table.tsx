"use client"

import { useState, type ReactNode } from "react"
import { BarChart3Icon, TableIcon } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export type ChartTable = { caption: string; headers: string[]; rows: (string | number)[][]; numeric?: boolean[] }

/**
 * Design spec 13.1 item 8: every chart offers "View as table", so the figures
 * behind the picture can be read, copied and checked by screen readers.
 */
export function ChartOrTable({ table, children }: { table: ChartTable; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false)
  return (
    <div className="space-y-2">
      <div className="flex justify-end print:hidden">
        <button
          type="button"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-[var(--hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {asTable ? <BarChart3Icon className="size-3.5" /> : <TableIcon className="size-3.5" />}
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>
      {asTable ? (
        <Table>
          <caption className="sr-only">{table.caption}</caption>
          <TableHeader>
            <TableRow>
              {table.headers.map((h, i) => (
                <TableHead key={h} className={table.numeric?.[i] ? "text-right" : undefined}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.rows.map((r, ri) => (
              <TableRow key={ri}>
                {r.map((c, ci) => (
                  <TableCell key={ci} className={table.numeric?.[ci] ? "text-right" : undefined}>{c}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <div role="img" aria-label={table.caption}>{children}</div>
      )}
    </div>
  )
}
