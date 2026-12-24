/* eslint-disable @typescript-eslint/no-explicit-any -- audit fixture copied as delivered */
// SEC-01 (cov): an emailed token_hash link must not start a session on a plain GET.
// Today GET /auth/confirm calls verifyOtp at once, so anyone can send a victim their OWN
// sign-up, magic-link or recovery link and the victim's browser is silently signed in to the
// attacker's account (login CSRF / session swap; also burns links that mail scanners pre-open).
// Expected fix: GET renders a small page with a POST form ("Continue"); verifyOtp runs only on
// POST from this site's own origin. Copy to tests/golden/security/ and run with vitest.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const verifyOtp = vi.fn(async () => ({ data: { session: { access_token: "t" } }, error: null }));
const client = {
  auth: { verifyOtp, getUser: async () => ({ data: { user: { id: "victim" } } }), signOut: vi.fn(async () => ({ error: null })) },
  rpc: vi.fn(async () => ({ data: null, error: null })),
};
vi.mock("@/lib/supabase/auth", () => ({ createSupabaseServerClient: async () => client }));

const ORIGIN = "https://covenant.verexonconsultancy.com";
const LINK = `${ORIGIN}/auth/confirm?token_hash=attackers-own-token-hash&type=signup`;

beforeEach(() => verifyOtp.mockClear());

describe("SEC-01 cov /auth/confirm", () => {
  it("a GET of the emailed link does not exchange the token (no session from a link click alone)", async () => {
    const mod: any = await import("@/app/auth/confirm/route");
    await mod.GET(new NextRequest(LINK));
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("a cross-site POST does not exchange the token either", async () => {
    const mod: any = await import("@/app/auth/confirm/route");
    if (typeof mod.POST !== "function") {
      // No POST handler yet: the GET test above is the failing case. Nothing more to check.
      expect(typeof mod.GET).toBe("function");
      return;
    }
    const body = new URLSearchParams({ token_hash: "attackers-own-token-hash", type: "signup" });
    await mod.POST(new NextRequest(`${ORIGIN}/auth/confirm`, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example", "sec-fetch-site": "cross-site" } }));
    await mod.POST(new NextRequest(`${ORIGIN}/auth/confirm`, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://www.verexonconsultancy.com", "sec-fetch-site": "same-site" } }));
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("guard: a same-origin POST from the confirm page does sign in (only checked once a POST handler exists)", async () => {
    const mod: any = await import("@/app/auth/confirm/route");
    if (typeof mod.POST !== "function") return;
    const body = new URLSearchParams({ token_hash: "real-token-hash", type: "signup" });
    await mod.POST(new NextRequest(`${ORIGIN}/auth/confirm`, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded", origin: ORIGIN, "sec-fetch-site": "same-origin" } }));
    expect(verifyOtp).toHaveBeenCalledTimes(1);
  });
});
