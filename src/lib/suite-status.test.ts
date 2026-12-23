import { describe, expect, it } from "vitest"
import { buildStatus } from "@/platform-kit/status"
import { covenantStatusInput, pickSuite, type CovenantStatusSource } from "@/lib/suite-status"
import { groupBySuite, type SuiteProduct } from "@/lib/suite"

const F1 = "11111111-1111-4111-8111-111111111111"
const F2 = "22222222-2222-4222-8222-222222222222"

const base = (over: Partial<CovenantStatusSource> = {}): CovenantStatusSource => ({
  facilityIds: [F1, F2],
  results: [
    { facilityId: F1, label: "Net leverage", status: "pass", headroomPct: 0.32 },
    { facilityId: F2, label: "Interest cover", status: "pass", headroomPct: 0.18 },
  ],
  nextTest: "2027-03-31",
  certificatesAwaitingApproval: 0,
  sample: false,
  ...over,
})

describe("covenantStatusInput", () => {
  it("publishes nothing when the company has no facilities", () => {
    expect(covenantStatusInput(base({ facilityIds: [], results: [] }))).toBeNull()
  })

  it("is ok with the four figures when every covenant is within limits", () => {
    const s = covenantStatusInput(base())!
    expect(s.headline).toBe("All covenants within limits")
    expect(s.tone).toBe("ok")
    expect(s.attention).toEqual([])
    expect(s.figures).toEqual([
      { label: "Facilities", value: "2", tone: "ok" },
      { label: "Covenants in breach", value: "0", tone: "ok" },
      { label: "Lowest headroom", value: "18%", tone: "ok" },
      { label: "Next test date", value: "31 Mar 2027", tone: "ok" },
    ])
  })

  it("acts on breaches, worst first, linking to the facility page without its name", () => {
    const s = covenantStatusInput(
      base({
        results: [
          { facilityId: F1, label: "Net leverage", status: "breach", headroomPct: -0.05 },
          { facilityId: F2, label: "Interest cover", status: "breach", headroomPct: -0.2 },
          { facilityId: F2, label: "Minimum liquidity", status: "watch", headroomPct: 0.08 },
        ],
      }),
    )!
    expect(s.headline).toBe("2 covenants in breach")
    expect(s.tone).toBe("act")
    expect(s.attention).toEqual([
      { label: "Facility 2: Interest cover in breach", tone: "act", path: `/facilities/${F2}` },
      { label: "Facility 1: Net leverage in breach", tone: "act", path: `/facilities/${F1}` },
      { label: "Facility 2: Minimum liquidity headroom 8%", tone: "watch", path: `/facilities/${F2}` },
    ])
    expect(s.figures![1]).toEqual({ label: "Covenants in breach", value: "2", tone: "act" })
    expect(s.figures![2]).toEqual({ label: "Lowest headroom", value: "-20%", tone: "act" })
  })

  it("watches headroom under 10% and names the lowest in the headline", () => {
    const s = covenantStatusInput(base({ results: [{ facilityId: F1, label: "Net leverage", status: "watch", headroomPct: 0.08 }] }))!
    expect(s.headline).toBe("Lowest headroom 8%")
    expect(s.tone).toBe("watch")
    expect(s.figures![2].tone).toBe("watch")
    expect(s.attention).toHaveLength(1)
  })

  it("does not watch headroom of exactly 10%", () => {
    const s = covenantStatusInput(base({ results: [{ facilityId: F1, label: "Net leverage", status: "watch", headroomPct: 0.1 }] }))!
    expect(s.tone).toBe("ok")
    expect(s.attention).toEqual([])
  })

  it("watches certificates awaiting approval and always keeps them in the five items", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ facilityId: F1, label: `Covenant ${i}`, status: "breach" as const, headroomPct: -0.01 * i }))
    const s = covenantStatusInput(base({ results: many, certificatesAwaitingApproval: 2 }))!
    expect(s.attention).toHaveLength(5)
    expect(s.attention![4]).toEqual({ label: "2 certificates awaiting approval", tone: "watch", path: "/certificates" })

    const calm = covenantStatusInput(base({ certificatesAwaitingApproval: 1 }))!
    expect(calm.tone).toBe("watch")
    expect(calm.headline).toBe("All covenants within limits")
    expect(calm.attention).toEqual([{ label: "1 certificate awaiting approval", tone: "watch", path: "/certificates" }])
  })

  it("is honest when nothing has been tested or figures are missing", () => {
    const none = covenantStatusInput(base({ results: [], nextTest: null }))!
    expect(none.headline).toBe("No covenant result yet")
    expect(none.figures![2].value).toBe("Not tested")
    expect(none.figures![3].value).toBe("None")

    const some = covenantStatusInput(
      base({ results: [{ facilityId: F1, label: "Net leverage", status: "pass", headroomPct: 0.3 }, { facilityId: F2, label: "Interest cover", status: "not_available", headroomPct: null }] }),
    )!
    expect(some.headline).toBe("All tested covenants within limits")
  })

  it("marks sample data in the headline", () => {
    expect(covenantStatusInput(base({ sample: true }))!.headline).toBe("All covenants within limits (sample data)")
  })

  it("passes the kit's contract unchanged", () => {
    const input = covenantStatusInput(
      base({ results: [{ facilityId: F1, label: "Net leverage", status: "breach", headroomPct: -0.1 }], certificatesAwaitingApproval: 1 }),
    )!
    const payload = buildStatus(input)!
    expect(payload.p_tone).toBe("act")
    expect(payload.p_figures).toHaveLength(4)
    expect(payload.p_attention.map((a) => a.path)).toEqual([`/facilities/${F1}`, "/certificates"])
  })
})

describe("pickSuite", () => {
  const p = (key: string, suite: string, current = false): SuiteProduct => ({ key, name: key, url: `https://${key}.verexonconsultancy.com`, current, suite })
  const cov = p("covenant_engine", "both", true)

  it("uses ?s= only for a suite the user's switcher shows", () => {
    expect(pickSuite("investor", groupBySuite([cov, p("cfo_suite", "founder"), p("war_room", "investor")]))).toBe("investor")
    expect(pickSuite("investor", groupBySuite([cov, p("cfo_suite", "founder")]))).toBe("founder")
    expect(pickSuite(["founder", "investor"], [])).toBe("founder")
  })
  it("follows the switcher's grouping when ?s= is missing or invalid", () => {
    expect(pickSuite(undefined, groupBySuite([cov, p("cfo_suite", "founder")]))).toBe("founder")
    expect(pickSuite("assurance", groupBySuite([cov, p("war_room", "investor")]))).toBe("investor")
    expect(pickSuite(undefined, groupBySuite([cov, p("cfo_suite", "founder"), p("war_room", "investor")]))).toBe("founder")
    expect(pickSuite(undefined, [])).toBe("founder")
  })
})
