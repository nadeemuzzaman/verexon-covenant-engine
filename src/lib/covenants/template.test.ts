import { describe, expect, it } from "vitest"
import ExcelJS from "exceljs"
import { buildTemplate } from "./template"
import { matchField, parseInputSheet } from "./parse"
import { FIELD_LABELS } from "./periods"

async function rowsOf(wb: ExcelJS.Workbook) {
  // Round-trip through bytes, as a downloaded and re-uploaded file would be.
  const back = new ExcelJS.Workbook()
  await back.xlsx.load(await wb.xlsx.writeBuffer())
  const ws = back.getWorksheet("Inputs")!
  const rows: unknown[][] = []
  ws.eachRow({ includeEmpty: true }, (r) => {
    const vals = r.values as unknown[]
    rows.push(vals.slice(1, 6).map((v) => (v === undefined ? null : v)))
  })
  return rows
}

describe("inputs template", () => {
  it("every label the app writes is one the parser reads", () => {
    for (const [field, label] of Object.entries(FIELD_LABELS)) expect(matchField(label)).toBe(field)
  })

  it("reads back as four periods, the last a projection, with no figures", async () => {
    const res = parseInputSheet((await rowsOf(buildTemplate())) as never)
    expect(res.periods.map((p) => p.periodEnd)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"])
    expect(res.periods.map((p) => p.isProjection)).toEqual([false, false, false, true])
  })

  it("reads every labelled row once the template is filled in", async () => {
    const wb = buildTemplate()
    const ws = wb.getWorksheet("Inputs")!
    for (let r = 6; r <= ws.rowCount; r++) {
      const label = String(ws.getRow(r).getCell(1).value ?? "")
      if (!label || /^Income and cash flow for the period|^Balances at period end$/.test(label)) continue
      for (let c = 2; c <= 5; c++) ws.getRow(r).getCell(c).value = 1000 * r + c
    }
    const res = parseInputSheet((await rowsOf(wb)) as never)
    expect(res.unrecognisedRows).toEqual([])
    expect(res.problems.filter((p) => p.severity === "error")).toEqual([])
    const filled = Object.values(res.periods[0].values).filter((v) => typeof v === "number")
    expect(filled.length).toBe(14)
  })

  it("a filled export reads back with the same figures", async () => {
    const periods = [
      { periodEnd: "2025-12-31", periodMonths: 3 as const, isProjection: false, values: { ebitda: 1_250_000, ebitda_addbacks: 80_000, interest_expense: 210_000, total_debt: 9_400_000, cash: null } },
      { periodEnd: "2026-03-31", periodMonths: 3 as const, isProjection: true, values: { ebitda: -40_000, total_debt: 9_100_000 } },
    ]
    const res = parseInputSheet((await rowsOf(buildTemplate(periods))) as never)
    expect(res.periods.map((p) => [p.periodEnd, p.isProjection])).toEqual([["2025-12-31", false], ["2026-03-31", true]])
    expect(res.periods[0].values.ebitda).toBe(1_250_000)
    expect(res.periods[0].values.ebitda_addbacks).toBe(80_000)
    expect(res.periods[0].values.cash ?? null).toBeNull()
    expect(res.periods[1].values.ebitda).toBe(-40_000)
  })
})
