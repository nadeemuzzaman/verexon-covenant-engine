// Parses an uploaded financial inputs sheet (from the template, or any sheet
// laid out the same way) into periods, and reports every problem it finds.
// Errors stop the import; warnings are imported and flagged for review.
//
// Layout: column A holds the labels, one column per period.
//   Period end        | 2026-03-31 | 2026-06-30 | ...
//   Months in period  | 3          | 3          | ...
//   Projection        | no         | no         | ...   (optional)
//   Units             | thousands                       (optional, one cell: full, thousands or millions)
//   Revenue           | 1,250      | 1,310      | ...
//   ...

import { isIsoDate, toMonthEnd, readableDate } from "./periods"
import type { FinancialField } from "./types"

export type Cell = string | number | boolean | Date | null | undefined

export type ParsedPeriod = {
  periodEnd: string
  periodMonths: 1 | 3 | 6 | 12
  isProjection: boolean
  values: Partial<Record<FinancialField, number | null>>
  column: string
}

export type ParseProblem = { severity: "error" | "warning"; where: string; message: string }

export type ParseResult = {
  periods: ParsedPeriod[]
  problems: ParseProblem[]
  units: "full" | "thousands" | "millions"
  unrecognisedRows: string[]
}

/** Accepted row labels for each field (lower case, punctuation ignored). */
export const FIELD_ALIASES: Record<FinancialField, string[]> = {
  revenue: ["revenue", "revenues", "sales", "net sales", "turnover", "total revenue", "net revenue"],
  ebitda: ["ebitda", "reported ebitda", "ebitda reported", "operating ebitda"],
  ebitda_addbacks: ["ebitda adjustments", "ebitda addbacks", "add backs", "addbacks", "adjustments", "permitted adjustments", "ebitda add backs"],
  interest_expense: ["interest expense", "interest", "finance costs", "interest paid", "net interest"],
  scheduled_principal: ["scheduled principal", "principal repayments", "scheduled principal repayments", "principal", "debt repayments", "loan repayments"],
  lease_payments: ["lease payments", "rent", "lease and rent payments", "rent and lease payments", "rentals"],
  taxes_paid: ["taxes paid", "cash taxes", "cash taxes paid", "tax paid", "income tax paid"],
  capex: ["capex", "capital expenditure", "capital expenditures", "purchase of fixed assets", "purchase of ppe"],
  cash: ["cash", "cash and cash equivalents", "cash and equivalents", "cash balance"],
  total_debt: ["total debt", "debt", "total financial debt", "borrowings", "total borrowings", "gross debt"],
  current_assets: ["current assets", "total current assets"],
  current_liabilities: ["current liabilities", "total current liabilities"],
  total_equity: ["total equity", "equity", "net worth", "shareholders equity", "shareholders funds", "net assets"],
  intangible_assets: ["intangible assets", "intangibles", "goodwill and intangibles", "intangible assets and goodwill", "goodwill"],
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

const LABEL_INDEX = new Map<string, FinancialField>()
for (const [field, aliases] of Object.entries(FIELD_ALIASES) as [FinancialField, string[]][]) {
  for (const a of aliases) LABEL_INDEX.set(norm(a), field)
}

export function matchField(label: string): FinancialField | null {
  return LABEL_INDEX.get(norm(label)) ?? null
}

function colName(i: number): string {
  let n = i + 1
  let s = ""
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

/** Parses an amount the way accountants write them: 1,234 / (1,234) / -1234 / $1,234 / 1 234. Blank, "-" and "n/a" are blank. */
export function parseAmount(cell: Cell): { value: number | null; error: string | null } {
  if (cell === null || cell === undefined) return { value: null, error: null }
  if (typeof cell === "number") return Number.isFinite(cell) ? { value: cell, error: null } : { value: null, error: "not a number" }
  if (typeof cell === "boolean" || cell instanceof Date) return { value: null, error: "not an amount" }
  let s = String(cell).trim()
  if (s === "" || s === "-" || s === "--" || /^n\/?a$/i.test(s) || s === "—") return { value: null, error: null }
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  s = s.replace(/^USD\s*/i, "").replace(/\$/g, "").replace(/[\s, ]/g, "")
  // A figure written both in brackets and with a minus sign is ambiguous: ask.
  if (negative && /[-−]/.test(s)) return { value: null, error: `"${String(cell).trim()}" has both brackets and a minus sign` }
  if (s.endsWith("-")) {
    negative = !negative
    s = s.slice(0, -1)
  }
  if (s.startsWith("-")) {
    negative = !negative
    s = s.slice(1)
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return { value: null, error: `"${String(cell).trim()}" is not an amount` }
  const n = Number(s)
  return { value: negative ? -n : n, error: null }
}

/** Accepts a real date, an ISO date, 31/03/2026 (day first), Mar-2026 or "Mar 2026", and an Excel serial. */
export function parseDate(cell: Cell): string | null {
  if (cell === null || cell === undefined || cell === "") return null
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) return toMonthEnd(cell.toISOString().slice(0, 10))
  if (typeof cell === "number" && cell > 20000 && cell < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + cell * 86400000)
    return toMonthEnd(d.toISOString().slice(0, 10))
  }
  const s = String(cell).trim()
  if (isIsoDate(s)) return toMonthEnd(s)
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) {
    const day = Number(m[1])
    const month = Number(m[2])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return toMonthEnd(`${m[3]}-${String(month).padStart(2, "0")}-01`)
    return null
  }
  m = s.match(/^([A-Za-z]{3,9})[\s-]+(\d{4})$/)
  if (m) {
    const idx = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].slice(0, 3).toLowerCase())
    if (idx >= 0) return toMonthEnd(`${m[2]}-${String(idx + 1).padStart(2, "0")}-01`)
  }
  return null
}

const UNIT_FACTOR = { full: 1, thousands: 1_000, millions: 1_000_000 } as const

export function parseInputSheet(rows: Cell[][]): ParseResult {
  const problems: ParseProblem[] = []
  const unrecognisedRows: string[] = []
  let units: ParseResult["units"] = "full"

  const labelOf = (r: Cell[]) => (r[0] === null || r[0] === undefined ? "" : String(r[0]).trim())
  const findRow = (...names: string[]) => rows.findIndex((r) => names.includes(norm(labelOf(r))))

  const endRow = findRow("period end", "period ending", "period end date", "as at", "date")
  if (endRow < 0) {
    return { periods: [], problems: [{ severity: "error", where: "Column A", message: 'No "Period end" row. Use the template, or add a row labelled "Period end" with one date per column.' }], units, unrecognisedRows }
  }
  const monthsRow = findRow("months in period", "months", "period length", "period months")
  const projRow = findRow("projection", "forecast", "is projection", "projected")
  const unitsRow = findRow("units", "unit", "amounts in")

  if (unitsRow >= 0) {
    const u = norm(String(rows[unitsRow][1] ?? ""))
    if (u === "thousands" || u === "000" || u === "000s" || u === "k") units = "thousands"
    else if (u === "millions" || u === "m" || u === "mn") units = "millions"
    else if (u === "" || u === "full" || u === "full figures" || u === "units" || u === "usd") units = "full"
    else problems.push({ severity: "error", where: `Row ${unitsRow + 1}`, message: `Units "${rows[unitsRow][1]}" isn't recognised. Use full, thousands or millions.` })
  }

  const header = rows[endRow]
  const columns: { idx: number; periodEnd: string; months: 1 | 3 | 6 | 12; projection: boolean }[] = []
  for (let c = 1; c < header.length; c++) {
    const cell = header[c]
    if (cell === null || cell === undefined || String(cell).trim() === "") continue
    const where = `Column ${colName(c)}`
    const periodEnd = parseDate(cell)
    if (!periodEnd) {
      problems.push({ severity: "error", where, message: `"${String(cell)}" in the Period end row isn't a date. Use YYYY-MM-DD.` })
      continue
    }
    let months: number = 3
    if (monthsRow >= 0) {
      const raw = rows[monthsRow]?.[c]
      const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim())
      if (raw === null || raw === undefined || String(raw).trim() === "") {
        problems.push({ severity: "error", where, message: "Months in period is blank. Enter 1, 3, 6 or 12." })
        continue
      }
      if (![1, 3, 6, 12].includes(n)) {
        problems.push({ severity: "error", where, message: `Months in period is ${raw}. Use 1, 3, 6 or 12.` })
        continue
      }
      months = n
    } else {
      problems.push({ severity: "warning", where, message: "No Months in period row, so this column is read as a quarter (3 months)." })
    }
    let projection = false
    if (projRow >= 0) {
      const raw = norm(String(rows[projRow]?.[c] ?? ""))
      projection = ["yes", "y", "true", "1", "projection", "forecast", "budget"].includes(raw)
    }
    columns.push({ idx: c, periodEnd, months: months as 1 | 3 | 6 | 12, projection })
  }

  // Duplicate periods in the file.
  const seen = new Map<string, string>()
  for (const col of columns) {
    const key = `${col.periodEnd}|${col.months}|${col.projection}`
    if (seen.has(key)) {
      problems.push({ severity: "error", where: `Column ${colName(col.idx)}`, message: `Same period as column ${seen.get(key)} (${col.months} months to ${readableDate(col.periodEnd)}). Remove one.` })
    } else seen.set(key, colName(col.idx))
  }

  const factor = UNIT_FACTOR[units]
  const values = new Map<number, Partial<Record<FinancialField, number | null>>>()
  for (const col of columns) values.set(col.idx, {})
  const fieldRows = new Map<FinancialField, number>()

  for (let r = 0; r < rows.length; r++) {
    if (r === endRow || r === monthsRow || r === projRow || r === unitsRow) continue
    const label = labelOf(rows[r])
    if (!label) continue
    const field = matchField(label)
    if (!field) {
      const hasNumbers = rows[r].slice(1).some((c) => c !== null && c !== undefined && String(c).trim() !== "")
      if (hasNumbers) unrecognisedRows.push(label)
      continue
    }
    if (fieldRows.has(field)) {
      problems.push({ severity: "error", where: `Row ${r + 1}`, message: `"${label}" is the same line item as row ${(fieldRows.get(field) as number) + 1}. Keep one row per line item.` })
      continue
    }
    fieldRows.set(field, r)
    for (const col of columns) {
      const { value, error } = parseAmount(rows[r][col.idx])
      if (error) {
        problems.push({ severity: "error", where: `${colName(col.idx)}${r + 1}`, message: `${label}: ${error}.` })
        continue
      }
      ;(values.get(col.idx) as Partial<Record<FinancialField, number | null>>)[field] = value === null ? null : value * factor
    }
  }

  if (fieldRows.size === 0) {
    problems.push({ severity: "error", where: "Column A", message: "No recognised line items. Check the labels in column A against the template." })
  }
  if (unrecognisedRows.length > 0) {
    problems.push({ severity: "warning", where: "Column A", message: `Not imported (label not recognised): ${unrecognisedRows.slice(0, 8).join(", ")}${unrecognisedRows.length > 8 ? "…" : ""}.` })
  }

  const periods: ParsedPeriod[] = columns
    .filter((c) => !problems.some((p) => p.severity === "error" && p.where.startsWith(`Column ${colName(c.idx)}`)))
    .map((c) => ({ periodEnd: c.periodEnd, periodMonths: c.months, isProjection: c.projection, values: values.get(c.idx) ?? {}, column: colName(c.idx) }))

  return { periods, problems, units, unrecognisedRows }
}

/** Splits CSV text into rows, honouring quotes. */
export function parseCsv(text: string): Cell[][] {
  const rows: Cell[][] = []
  let row: Cell[] = []
  let cur = ""
  let inQ = false
  const src = text.replace(/^﻿/, "")
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQ) {
      if (ch === '"' && src[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') inQ = false
      else cur += ch
    } else if (ch === '"') inQ = true
    else if (ch === ",") {
      row.push(cur)
      cur = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++
      row.push(cur)
      rows.push(row)
      row = []
      cur = ""
    } else cur += ch
  }
  if (cur !== "" || row.length) {
    row.push(cur)
    rows.push(row)
  }
  return rows
}
