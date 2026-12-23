// Golden scenario suite: synthetic messy borrower packs run end to end through
// import, data checks, covenant tests and the certificate gate. The rule each
// test pins: bad input is flagged or refused, and never shows as compliant.
// Runs in CI on every pull request and on main ("pnpm test").
import { describe, expect, it } from "vitest"
import { runTest } from "../engine"
import { parseAmount, parseCsv, parseInputSheet, type ParseResult } from "../parse"
import { checkAll, findGaps, requiredFields } from "../data-quality"
import type { Covenant, DataIssue, FinancialPeriod, MetricKey, TestResult } from "../types"
import { PACKS } from "./packs"

const TEST_DATE = "2026-12-31"
const OPTS = { today: "2027-02-15", defaultWatchBufferPct: 15 }

const COVENANTS: Covenant[] = (
  [
    ["net_leverage", "max", 3.5],
    ["interest_cover", "min", 3],
    ["dscr", "min", 1.2],
    ["current_ratio", "min", 1.2],
  ] as [MetricKey, "max" | "min", number][]
).map(([metric, operator, threshold], i) => ({
  id: `c${i}`, facilityId: "f", metric, operator, label: null, threshold, stepDowns: [], frequency: "quarterly",
  firstTestDate: "2026-12-31", watchBufferPct: null, equityCureAllowed: false, maxCures: 0, definition: null,
  clauseReference: null, active: true,
}))

type Run = {
  parsed: ParseResult
  errors: string[]
  warnings: string[]
  periods: FinancialPeriod[]
  issues: Map<string, DataIssue[]>
  results: Record<MetricKey, TestResult>
  /** The certificate gate: approval needs every test calculable and no unreviewed warnings on the periods used. */
  certificate: { canPrepare: boolean; openIssues: number }
}

function run(csv: string): Run {
  const parsed = parseInputSheet(parseCsv(csv))
  const periods: FinancialPeriod[] = parsed.periods.map((p, i) => ({
    id: `g${i}`, borrowerId: "b", periodEnd: p.periodEnd, periodMonths: p.periodMonths, isProjection: p.isProjection,
    values: p.values, source: "upload", issues: [], reviewedAt: null,
  }))
  const issues = checkAll(periods, requiredFields(COVENANTS))
  const results = Object.fromEntries(COVENANTS.map((c) => [c.metric, runTest(c, TEST_DATE, periods, [], OPTS)])) as Record<MetricKey, TestResult>
  const used = new Set(Object.values(results).flatMap((r) => r.periodIds))
  const openIssues = periods.filter((p) => used.has(p.id) && (issues.get(p.id) ?? []).some((i) => i.severity === "warning")).length
  return {
    parsed,
    errors: parsed.problems.filter((p) => p.severity === "error").map((p) => p.message),
    warnings: parsed.problems.filter((p) => p.severity === "warning").map((p) => p.message),
    periods,
    issues,
    results,
    certificate: { canPrepare: Object.values(results).every((r) => r.status !== "not_available" && r.status !== "upcoming"), openIssues },
  }
}

const codes = (r: Run) => [...r.issues.values()].flat().map((i) => i.code)
const compliant = (t: TestResult) => t.status === "pass" || t.status === "watch"

describe("golden packs: the control", () => {
  const r = run(PACKS.clean.csv)
  it("imports four quarters with nothing to flag", () => {
    expect(r.errors).toEqual([])
    expect(r.warnings).toEqual([])
    expect(r.periods).toHaveLength(4)
    expect(codes(r).filter((c) => c !== "overlapping_periods")).toEqual([])
  })
  it("gives the expected results", () => {
    expect(r.results.net_leverage.value).toBeCloseTo(2.6)
    expect(r.results.interest_cover.value).toBeCloseTo(5)
    expect(r.results.dscr.value).toBeCloseTo(800 / 600)
    expect(r.results.current_ratio.value).toBeCloseTo(1.5)
    expect(Object.values(r.results).every(compliant)).toBe(true)
    expect(r.certificate).toEqual({ canPrepare: true, openIssues: 0 })
  })
})

describe("golden packs: wrong signs", () => {
  const r = run(PACKS.signFlip.csv)
  it("flags each negative outflow", () => {
    expect(codes(r).filter((c) => c === "negative_outflow").length).toBe(8)
  })
  it("does not pass interest cover or DSCR on a negative interest figure", () => {
    expect(r.results.interest_cover.status).toBe("not_available")
    expect(r.results.interest_cover.notes[0]).toMatch(/Check the sign/)
    expect(r.results.dscr.status).toBe("not_available")
    expect(r.results.dscr.notes[0]).toMatch(/Interest is negative/)
  })
  it("blocks the certificate until the signs are fixed", () => {
    expect(r.certificate.canPrepare).toBe(false)
  })
  it("never lets a negative capex add to cash flow available", () => {
    const capexOnly = run(PACKS.clean.csv.replace("Capex,30,30,30,30", "Capex,(30),(30),(30),(30)"))
    // Capex counted as nil: 1,000 - 80 = 920 over 600, not 1,040 over 600.
    expect(capexOnly.results.dscr.value).toBeCloseTo(920 / 600)
    expect(capexOnly.results.dscr.notes.join(" ")).toMatch(/counted as nil/)
  })
})

describe("golden packs: year-to-date figures", () => {
  const r = run(PACKS.yearToDate.csv)
  it("spots figures that grow with the quarter count", () => {
    expect(codes(r)).toContain("year_to_date")
  })
  it("leaves a warning on the periods the tests use, so the certificate can't be approved unreviewed", () => {
    // Summed as quarters, EBITDA reads 1,500 and leverage passes at 1.7x; the real
    // figure is 600 and a 4.3x breach. Only the review step stands between them.
    expect(r.results.net_leverage.value).toBeCloseTo(2600 / 1500)
    expect(r.certificate.openIssues).toBeGreaterThan(0)
  })
  it("does not flag ordinary growth", () => {
    const growth = run(HEAD_SWAP(PACKS.clean.csv, "Revenue", [1000, 1100, 1200, 1300]))
    expect(codes(growth)).not.toContain("year_to_date")
  })
})

describe("golden packs: missing period", () => {
  const r = run(PACKS.missingPeriod.csv)
  it("finds the gap", () => {
    expect(r.periods).toHaveLength(3)
    expect(findGaps(r.periods).join(" ")).toMatch(/Jun 2026/)
  })
  it("refuses twelve-month tests rather than treating the quarter as zero", () => {
    for (const m of ["net_leverage", "interest_cover", "dscr"] as const) {
      expect(r.results[m].status).toBe("not_available")
      expect(r.results[m].value).toBeNull()
    }
    expect(r.results.current_ratio.value).toBeCloseTo(1.5)
    expect(r.certificate.canPrepare).toBe(false)
  })
})

describe("golden packs: mixed currencies", () => {
  it("converts a dirham sheet at the fixed peg and says so", () => {
    const r = run(PACKS.otherCurrencyUnits.csv)
    expect(r.errors).toEqual([])
    expect(r.parsed.conversion?.currency).toBe("AED")
    expect(r.periods[0].values.revenue).toBeCloseTo(1_000_000 / 3.6725, 1)
    expect(r.warnings.join(" ")).toMatch(/AED converted to USD.*3\.6725 \(fixed peg\)/)
    // Ratios don't change with one rate.
    expect(r.results.net_leverage.value).toBeCloseTo(2.6)
  })
  it("asks for a rate when the currency has no peg", () => {
    const r = run(PACKS.floatingNoRate.csv)
    expect(r.errors.join(" ")).toMatch(/no exchange rate.*Rate per USD/)
  })
  it("uses the average rate for profit and loss and the closing rate for balances", () => {
    const r = run(PACKS.floatingWithRates.csv)
    expect(r.errors).toEqual([])
    const q4 = r.periods[3].values
    expect(q4.ebitda).toBeCloseTo(250 / 280, 2)
    expect(q4.total_debt).toBeCloseTo(3000 / 250, 2)
  })
  it("catches a rate typed upside down", () => {
    const r = run(PACKS.invertedRate.csv)
    expect(r.errors[0]).toMatch(/looks upside down/)
  })
  it("refuses dollar marks in a sheet kept in another currency, and unclear currency names", () => {
    const usdCell = run("Currency,AED\n" + PACKS.clean.csv.replace("Cash,400,400,400,400", "Cash,400,400,400,$400"))
    expect(usdCell.errors.join(" ")).toMatch(/marked US dollars in a sheet kept in AED/)
    const riyals = run("Units,riyals thousands\n" + PACKS.clean.csv)
    expect(riyals.errors.join(" ")).toMatch(/more than one currency/)
  })
  it("refuses a single cell in another currency, naming it", () => {
    const r = run(PACKS.otherCurrencyCell.csv)
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0]).toMatch(/Cash: "AED 1,470" is in AED, not USD/)
  })
  it("reads other currency marks the same way", () => {
    for (const s of ["PKR 250,000", "€1,200", "£900", "1,200 SAR", "Rs. 40,000"]) expect(parseAmount(s).error).toMatch(/not USD/)
    expect(parseAmount("USD 1,200").value).toBe(1200)
    expect(parseAmount("$1,200").value).toBe(1200)
  })
})

describe("golden packs: restated numbers", () => {
  const r = run(PACKS.restated.csv)
  it("uses the restated column and says so", () => {
    expect(r.errors).toEqual([])
    expect(r.periods).toHaveLength(4)
    expect(r.periods.find((p) => p.periodEnd === "2026-09-30")?.values.ebitda).toBe(180)
    expect(r.warnings.join(" ")).toMatch(/restated figures are used/)
  })
  it("computes on the restated figure", () => {
    expect(r.results.net_leverage.value).toBeCloseTo(2600 / 930)
  })
  it("refuses two unmarked columns for one period", () => {
    const dup = run(PACKS.restated.csv.replace("2026-09-30 (restated)", "2026-09-30"))
    expect(dup.errors.join(" ")).toMatch(/mark the corrected one "restated"/)
  })
})

describe("golden packs: an accountant's working sheet", () => {
  const r = run(PACKS.sloppy.csv)
  it("reads word labels, odd dates, thousands and footnotes without errors", () => {
    expect(r.errors).toEqual([])
    expect(r.parsed.units).toBe("thousands")
    expect(r.periods.map((p) => p.periodEnd)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"])
    expect(r.periods.every((p) => p.periodMonths === 3)).toBe(true)
    expect(r.periods[1].values.revenue).toBe(1_000_000)
    expect(r.periods[3].values.total_equity).toBe(2_000_000)
  })
  it("tells the reader what it dropped or cleaned", () => {
    expect(r.warnings.join(" ")).toMatch(/Footnote marks were removed from 2 figures/)
    expect(r.warnings.join(" ")).toMatch(/Not imported.*Memo: headroom per management/)
  })
  it("ignores management's own headroom figure and computes its own", () => {
    expect(r.results.net_leverage.value).toBeCloseTo(2.6)
  })
})

describe("golden packs: figures that don't add up", () => {
  const r = run(PACKS.unbalanced.csv)
  it("flags each inconsistency", () => {
    expect(codes(r)).toEqual(expect.arrayContaining(["cash_above_current_assets", "ebitda_above_revenue", "negative_debt"]))
  })
  it("does not pass leverage on negative debt", () => {
    expect(r.results.net_leverage.status).toBe("not_available")
    expect(r.results.net_leverage.notes[0]).toMatch(/Total debt is negative/)
  })
})

describe("golden packs: units mix-up", () => {
  const r = run(PACKS.unitsMixUp.csv)
  it("flags the jump in the quarter pasted in full figures", () => {
    expect(codes(r)).toContain("implausible_jump")
    expect(r.certificate.openIssues).toBeGreaterThan(0)
  })
})

describe("golden packs: quarter names", () => {
  it("explains that a quarter name is not a date", () => {
    const r = run(PACKS.quarterNames.csv)
    expect(r.periods).toHaveLength(0)
    expect(r.errors[0]).toMatch(/period name, not a date/)
  })
})

describe("golden packs: no pack crashes or returns a non-number", () => {
  it("holds for every pack and for scrambled cells", () => {
    let seed = 7
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const junk = ["", "-", "n/a", "(", "1,2,3", "∞", "NaN", "1e9", "—", "TBC", "#REF!", "0", "(0)", "12%", "−5", "1 000", "AED", "31/02/2026"]
    const scrambled = Array.from({ length: 40 }, () =>
      PACKS.clean.csv.replace(/\b\d{2,4}\b(?!-)/g, (m) => (rand() < 0.15 ? junk[Math.floor(rand() * junk.length)] : m)),
    )
    for (const csv of [...Object.values(PACKS).map((p) => p.csv), ...scrambled]) {
      const r = run(csv)
      for (const t of Object.values(r.results)) {
        expect(t.value === null || Number.isFinite(t.value)).toBe(true)
        if (t.status === "pass" || t.status === "watch") expect(t.value === null ? t.notes[0] : "ok").toBeTruthy()
      }
    }
  })
})

describe("parser details found by the golden packs", () => {
  it("reads the Unicode minus and dashes as a minus sign", () => {
    expect(parseAmount("−1,250").value).toBe(-1250)
    expect(parseAmount("–40").value).toBe(-40)
  })
  it("explains dots used between thousands", () => {
    expect(parseAmount("1.234.567").error).toMatch(/dots between thousands. Write it as 1,234,567/)
    expect(parseAmount("1.234.567,89").error).toMatch(/Write it as 1,234,567/)
    expect(parseAmount("1.5").value).toBe(1.5)
  })
  it("reads units written several ways", () => {
    const units = (u: string) => parseInputSheet(parseCsv(`Units,${u}\n${"Period end,2026-03-31\nEBITDA,1\n"}`)).units
    expect(units("USD (000)")).toBe("thousands")
    expect(units("in thousands")).toBe("thousands")
    expect(units("USD millions")).toBe("millions")
    expect(units("USD")).toBe("full")
  })
})

function HEAD_SWAP(csv: string, label: string, values: number[]) {
  return csv.replace(new RegExp(`^${label},.*$`, "m"), `${label},${values.join(",")}`)
}
