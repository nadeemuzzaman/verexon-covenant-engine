import { NextResponse } from "next/server"
import { requireApiUser } from "@/lib/supabase/auth"
import { buildTemplate } from "@/lib/covenants/template"

// Serves the financial inputs template (built in lib/covenants/template.ts).
export async function GET() {
  const user = await requireApiUser()
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 })

  const wb = buildTemplate()
  const buf = await wb.xlsx.writeBuffer()
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="covenant-inputs-template.xlsx"',
      "Cache-Control": "no-store",
    },
  })
}
