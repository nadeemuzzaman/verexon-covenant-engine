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
/** Currency marks other than USD. Figures in another currency must be converted first. */
const OTHER_CURRENCY = /^(?:(aed|sar|pkr|eur|gbp|inr|qar|kwd|omr|bhd|egp|rs\.?|dhs?)\b|[€£¥₹₨﷼])|(?:\b(aed|sar|pkr|eur|gbp|inr|qar|kwd|omr|bhd|egp)|[€£¥₹₨])$/i
/** Footnote marks accountants leave after a figure: 1,250* or 1,250† or 1,250[2]. */
const FOOTNOTE = /\s*(?:\*+|†|‡|\[\w{1,3}\])$/

export function parseAmount(cell: Cell): { value: number | null; error: string | null; footnote?: boolean } {
  if (cell === null || cell === undefined) return { value: null, error: null }
  if (typeof cell === "number") return Number.isFinite(cell) ? { value: cell, error: null } : { value: null, error: "not a number" }
  if (typeof cell === "boolean" || cell instanceof Date) return { value: null, error: "not an amount" }
  let s = String(cell).trim().replace(/\u00a0/g, " ")
  if (s === "" || s === "-" || s === "--" || /^n\/?a$/i.test(s) || s === "—") return { value: null, error: null }
  const cur = s.match(OTHER_CURRENCY)
  if (cur) {
    const code = (cur[1] || cur[2] || cur[0]).toUpperCase()
    return { value: null, error: `"${s}" is in ${code}, not USD. Convert it to USD first (the CFO Suite import converts at the daily rate)` }
  }
  let footnote = false
  if (FOOTNOTE.test(s)) {
    footnote = true
    s = s.replace(FOOTNOTE, "")
  }
  // Unicode minus and dash signs exported by some packages.
  s = s.replace(/[−–]/g, "-")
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
  return { value: negative ? -n : n, error: null, ...(footnote ? { footnote: true } : {}) }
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
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
  const monthOf = (w: string) => MONTHS.indexOf(w.slice(0, 3).toLowerCase())
  // Mar 2026, March-2026, Mar-26 (two-digit years are read as 20xx)
  m = s.match(/^([A-Za-z]{3,9})[\s-]+(\d{4}|\d{2})$/)
  if (m) {
    const idx = monthOf(m[1])
    const year = m[2].length === 2 ? `20${m[2]}` : m[2]
    if (idx >= 0) return toMonthEnd(`${year}-${String(idx + 1).padStart(2, "0")}-01`)
  }
  // 31-Mar-2026, 31 March 2026, 31-Mar-26
  m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s-]+(\d{4}|\d{2})$/)
  if (m) {
    const idx = monthOf(m[2])
    const year = m[3].length === 2 ? `20${m[3]}` : m[3]
    if (idx >= 0 && Number(m[1]) >= 1 && Number(m[1]) <= 31) return toMonthEnd(`${year}-${String(idx + 1).padStart(2, "0")}-01`)
  }
  return null
}

/** A period header may carry words accountants add: "2026-03-31 (restated)", "Mar 2026 audited". */
export function parsePeriodHeader(cell: Cell): { periodEnd: string | null; restated: boolean } {
  if (typeof cell !== "string") return { periodEnd: parseDate(cell), restated: false }
  const raw = cell.trim()
  const restated = /\brestated\b|\brevised\b|\bamended\b/i.test(raw)
  const cleaned = raw
    .replace(/\((?:[^)]*)\)/g, " ")
    .replace(/\b(restated|revised|amended|audited|unaudited|actuals?|mgmt|management|accounts|draft|final)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
  return { periodEnd: parseDate(cleaned), restated }
}

/** Months in period, as a number or the words accountants use. */
export function parseMonths(raw: Cell): number | null {
  if (typeof raw === "number") return raw
  const s = norm(String(raw ?? ""))
  if (s === "") return null
  if (/^\d+$/.test(s)) return Number(s)
  if (["month", "monthly", "m", "1m", "mth"].includes(s)) return 1
  if (["quarter", "quarterly", "q", "qtr", "3m", "q1", "q2", "q3", "q4"].includes(s)) return 3
  if (["half", "half year", "half yearly", "semi annual", "h1", "h2", "6m", "hy"].includes(s)) return 6
  if (["year", "annual", "yearly", "fy", "full year", "12m", "ltm"].includes(s)) return 12
  return Number.NaN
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
    // Keep words in brackets here: "USD (000)" means thousands.
    const u = String(rows[unitsRow][1] ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()
    const otherCcy = u.match(/\b(aed|sar|pkr|eur|gbp|inr|qar|kwd|omr|bhd|egp|rs|rupees?|dirhams?|riyals?|euros?|pounds?)\b/)
    if (otherCcy) {
      problems.push({ severity: "error", where: `Row ${unitsRow + 1}`, message: `Units say the figures are in ${otherCcy[1].toUpperCase()}. Covenant tests run in USD: convert the figures first, or bring them in through the CFO Suite import, which converts at the daily rate.` })
    } else if (/\b(thousands?|000s?|k|usd 000|usd000|000 usd)\b/.test(u) || u === "000") units = "thousands"
    else if (/\b(millions?|mn|mm|m)\b/.test(u)) units = "millions"
    else if (u === "" || u === "full" || u === "full figures" || u === "units" || u === "usd" || u === "us dollars" || u === "dollars") units = "full"
    else problems.push({ severity: "error", where: `Row ${unitsRow + 1}`, message: `Units "${rows[unitsRow][1]}" isn't recognised. Use full, thousands or millions.` })
  }

  const header = rows[endRow]
  const columns: { idx: number; periodEnd: string; months: 1 | 3 | 6 | 12; projection: boolean; restated: boolean }[] = []
  for (let c = 1; c < header.length; c++) {
    const cell = header[c]
    if (cell === null || cell === undefined || String(cell).trim() === "") continue
    const where = `Column ${colName(c)}`
    const { periodEnd, restated } = parsePeriodHeader(cell)
    if (!periodEnd) {
      const quarterLabel = /^\s*(q[1-4]|h[12]|fy)\s*\d{2,4}\s*$/i.test(String(cell))
      problems.push({
        severity: "error",
        where,
        message: quarterLabel
          ? `"${String(cell)}" is a period name, not a date, and quarters depend on the financial year. Enter the last day of the period, e.g. 2026-03-31.`
          : `"${String(cell)}" in the Period end row isn't a date. Use YYYY-MM-DD.`,
      })
      continue
    }
    let months: number = 3
    if (monthsRow >= 0) {
      const raw = rows[monthsRow]?.[c]
      const n = parseMonths(raw ?? null) ?? Number.NaN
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
    columns.push({ idx: c, periodEnd, months: months as 1 | 3 | 6 | 12, projection, restated })
  }

  // Duplicate periods in the file. A column marked restated replaces the
  // original column for the same period; anything else is ambiguous.
  const seen = new Map<string, (typeof columns)[number]>()
  const dropped = new Set<number>()
  for (const col of columns) {
    const key = `${col.periodEnd}|${col.months}|${col.projection}`
    const prior = seen.get(key)
    if (!prior) {
      seen.set(key, col)
      continue
    }
    if (col.restated !== prior.restated) {
      const [keep, drop] = col.restated ? [col, prior] : [prior, col]
      dropped.add(drop.idx)
      seen.set(key, keep)
      problems.push({ severity: "warning", where: `Column ${colName(drop.idx)}`, message: `Column ${colName(keep.idx)} restates the ${col.months} months to ${readableDate(col.periodEnd)}, so the restated figures are used and column ${colName(drop.idx)} is ignored.` })
    } else {
      problems.push({ severity: "error", where: `Column ${colName(col.idx)}`, message: `Same period as column ${colName(prior.idx)} (${col.months} months to ${readableDate(col.periodEnd)}). Remove one, or mark the corrected one "restated".` })
    }
  }
  for (const col of columns) {
    if (col.restated && !dropped.has(col.idx)) {
      problems.push({ severity: "warning", where: `Column ${colName(col.idx)}`, message: `Column ${colName(col.idx)} is marked restated. If figures for ${readableDate(col.periodEnd)} are already stored, tick "Replace existing periods with the same dates" so the restated figures take their place; the change is recorded in Activity.` })
    }
  }
  const kept = columns.filter((c) => !dropped.has(c.idx))

  const factor = UNIT_FACTOR[units]
  const values = new Map<number, Partial<Record<FinancialField, number | null>>>()
  for (const col of kept) values.set(col.idx, {})
  const footnotes: string[] = []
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
    for (const col of kept) {
      const { value, error, footnote } = parseAmount(rows[r][col.idx])
      if (error) {
        problems.push({ severity: "error", where: `${colName(col.idx)}${r + 1}`, message: `${label}: ${error}.` })
        continue
      }
      if (footnote) footnotes.push(`${colName(col.idx)}${r + 1}`)
      ;(values.get(col.idx) as Partial<Record<FinancialField, number | null>>)[field] = value === null ? null : value * factor
    }
  }

  if (footnotes.length > 0) {
    problems.push({ severity: "warning", where: footnotes.slice(0, 6).join(", "), message: `Footnote marks were removed from ${footnotes.length} figure${footnotes.length === 1 ? "" : "s"} (${footnotes.slice(0, 6).join(", ")}${footnotes.length > 6 ? "…" : ""}). Read the notes in the source file before relying on them.` })
  }
  if (fieldRows.size === 0) {
    problems.push({ severity: "error", where: "Column A", message: "No recognised line items. Check the labels in column A against the template." })
  }
  if (unrecognisedRows.length > 0) {
    problems.push({ severity: "warning", where: "Column A", message: `Not imported (label not recognised): ${unrecognisedRows.slice(0, 8).join(", ")}${unrecognisedRows.length > 8 ? "…" : ""}.` })
  }

  const periods: ParsedPeriod[] = kept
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
