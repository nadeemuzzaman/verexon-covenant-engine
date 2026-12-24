// Pins the referrer policy of the emailed-link Continue page (audit SEC-01, kit 1.9.1).
// With no-referrer a browser sends Origin: null on the page's POST and every link fails.
import { describe, expect, it } from "vitest"
import nextConfig from "../../next.config"
import { CONFIRM_PAGE_HEADERS } from "@/platform-kit/email-link"

describe("Continue page referrer policy", () => {
  it("the kit serves the page with same-origin", () => {
    expect(CONFIRM_PAGE_HEADERS["referrer-policy"]).toBe("same-origin")
  })
  it("next.config's last matching rule for /auth/confirm sets same-origin", async () => {
    const rules = (await nextConfig.headers!()) as { source: string; headers: { key: string; value: string }[] }[]
    const matches = rules.filter((r) => r.source === "/:path*" || r.source === "/auth/confirm")
    const last = [...matches].reverse().find((r) => r.headers.some((h) => h.key.toLowerCase() === "referrer-policy"))!
    expect(last.source).toBe("/auth/confirm")
    expect(last.headers.find((h) => h.key.toLowerCase() === "referrer-policy")!.value).toBe("same-origin")
    for (const r of rules) for (const h of r.headers) if (h.key.toLowerCase() === "referrer-policy") expect(h.value).not.toBe("no-referrer")
  })
})
