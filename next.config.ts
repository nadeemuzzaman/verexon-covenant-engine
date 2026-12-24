import type { NextConfig } from "next"

// Baseline security headers for a private financial portal.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  // Content-Security-Policy is set per request by src/proxy.ts with a nonce
  // (src/lib/csp.ts), so scripts need no 'unsafe-inline'.
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // exceljs is loaded from node_modules at run time instead of being bundled:
  // its patched unzipper (pnpm override, audit PLAT-02) names an optional S3
  // client inside a function the app never calls, which the bundler would
  // otherwise try to resolve.
  serverExternalPackages: ["exceljs"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The emailed-link Continue page (audit SEC-01) must send its POST with a real
      // Origin, so it keeps the kit's same-origin policy; this later rule wins over the
      // site-wide one for that route. Pinned by src/lib/confirm-headers.test.ts.
      { source: "/auth/confirm", headers: [{ key: "Referrer-Policy", value: "same-origin" }] },
    ]
  },
}

export default nextConfig
