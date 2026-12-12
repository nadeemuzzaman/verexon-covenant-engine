import { NextResponse } from "next/server"

// Public liveness probe for uptime monitoring. Reveals nothing about data or configuration.
export function GET() {
  return NextResponse.json({ status: "ok", timestamp: new Date().toISOString() })
}
