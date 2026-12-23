import { describe, expect, it } from "vitest"
import { METRIC_LABEL_LIST, METRIC_LABELS } from "./metrics-labels"
import { METRICS, metricFormHints } from "./metrics"

describe("metric labels (browser-safe split of metrics.ts)", () => {
  it("labels and definitions cover the same covenants, with the same names and directions", () => {
    expect(Object.keys(METRIC_LABELS).sort()).toEqual(Object.keys(METRICS).sort())
    for (const l of METRIC_LABEL_LIST) {
      const d = METRICS[l.key]
      expect([d.name, d.short, d.operator, d.kind, d.defaultThreshold]).toEqual([l.name, l.short, l.operator, l.kind, l.defaultThreshold])
    }
  })

  it("form hints carry display text and switches only", () => {
    const hints = metricFormHints()
    expect(Object.keys(hints).sort()).toEqual(Object.keys(METRICS).sort())
    expect(hints.net_leverage).toEqual({ formula: METRICS.net_leverage.formula, purpose: METRICS.net_leverage.purpose, typical: METRICS.net_leverage.typical, usesEbitda: true, curable: true, usuallyDiffers: METRICS.net_leverage.usuallyDiffers })
    expect(hints.net_leverage.usuallyDiffers).toMatch(/unrealised FX/)
    expect(hints.interest_cover.usuallyDiffers).toMatch(/amortised arrangement fees/)
    expect(hints.current_ratio.usuallyDiffers).toBeUndefined()
    expect(hints.max_capex.curable).toBe(false)
    expect(hints.current_ratio.usesEbitda).toBe(false)
  })
})
