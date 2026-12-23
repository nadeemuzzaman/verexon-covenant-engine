import { NextResponse, type NextRequest } from "next/server"
import { requireApiUser } from "@/lib/supabase/auth"
import { getWorkspaceData } from "@/lib/data"
import { buildTemplate } from "@/lib/covenants/template"

// One borrower's financial inputs in the upload template's layout, so figures
// can be corrected in Excel and uploaded back. Reads through the signed-in
// session, so row-level security decides what can be exported.
export async function GET(req: NextRequest) {
  const user = await requireApiUser()
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 })
  const wanted = req.nextUrl.searchParams.get("borrower")
  const data = await getWorkspaceData()
  if (!data) return NextResponse.json({ error: "No workspace." }, { status: 404 })
  const borrower = data.borrowers.find((b) => b.id === wanted)
  if (!borrower) return NextResponse.json({ error: "Borrower not found." }, { status: 404 })
  const periods = data.periods
    .filter((p) => p.borrowerId === borrower.id)
    .sort((a, b) => (a.periodEnd === b.periodEnd ? a.periodMonths - b.periodMonths : a.periodEnd.localeCompare(b.periodEnd)))
  if (periods.length === 0) return NextResponse.json({ error: "No financial inputs to export yet." }, { status: 404 })
  const buf = await buildTemplate(periods).xlsx.writeBuffer()
  const slug = borrower.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "borrower"
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${slug}-financial-inputs.xlsx"`,
      "Cache-Control": "no-store",
    },
  })
}
