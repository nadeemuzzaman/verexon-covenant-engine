import { NextResponse } from "next/server"
import ExcelJS from "exceljs"
import { requireApiUser } from "@/lib/supabase/auth"
import { FIELD_LABELS } from "@/lib/covenants/periods"
import { FLOW_FIELDS, BALANCE_FIELDS } from "@/lib/covenants/types"

// The financial inputs template: one column per period, labels in column A.
export async function GET() {
  const user = await requireApiUser()
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 })

  const wb = new ExcelJS.Workbook()
  wb.creator = "Verexon Covenant Engine"
  const ws = wb.addWorksheet("Inputs", { views: [{ state: "frozen", xSplit: 1, ySplit: 4 }] })
  ws.columns = [{ width: 46 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }]

  const header = ws.addRow(["Period end", "2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"])
  ws.addRow(["Months in period", 3, 3, 3, 3])
  ws.addRow(["Projection", "no", "no", "no", "yes"])
  ws.addRow(["Units", "full"])
  header.font = { bold: true }
  for (const r of [1, 2, 3, 4]) ws.getRow(r).getCell(1).font = { bold: true }

  ws.addRow(["Income and cash flow for the period (enter outflows as positive numbers)"]).font = { italic: true, color: { argb: "FF6B7280" } }
  for (const f of FLOW_FIELDS) ws.addRow([FIELD_LABELS[f]])
  ws.addRow(["Balances at period end"]).font = { italic: true, color: { argb: "FF6B7280" } }
  for (const f of BALANCE_FIELDS) ws.addRow([FIELD_LABELS[f]])
  for (let r = 6; r <= ws.rowCount; r++) for (let c = 2; c <= 5; c++) ws.getRow(r).getCell(c).numFmt = "#,##0;(#,##0)"

  const guide = wb.addWorksheet("How to fill")
  guide.columns = [{ width: 110 }]
  for (const line of [
    "How to fill the Inputs sheet",
    "",
    "1. One column per period. Period end is the last day of the period (YYYY-MM-DD). Months in period is 1, 3, 6 or 12.",
    "2. Enter each period's own activity, not year to date. A quarter is that quarter only.",
    "3. Projection: yes for forecast or budget periods. They give early warning and are never used on a certificate.",
    "4. Units: full, thousands or millions. Every figure on the sheet is read in that unit.",
    "5. Leave a cell blank only when the figure isn't known. Blank is never read as zero; enter 0 where there was none.",
    "6. Enter outflows (interest, principal, lease payments, tax paid, capex) as positive numbers. Negative values are flagged.",
    "7. EBITDA adjustments: only items the facility agreement permits. Large adjustments are flagged for review.",
    "8. Total debt: all financial debt, including the facility being tested, shareholder loans if the agreement counts them, and leases if it does.",
    "9. Keep the labels in column A as they are. Rows with labels the engine doesn't recognise are listed after upload and not imported.",
    "10. Currency: figures are read as US dollars. For books in another currency, add a row labelled Currency with its code (for example AED or PKR) under Units. AED, SAR, QAR, OMR, BHD and JOD convert at their fixed US dollar peg. Any other currency needs a row labelled Rate per USD (units of the currency per 1 US dollar) with one rate per period, or Average rate and Closing rate rows if the agreement converts profit and loss and balances at different rates.",
    "",
    "Tests and certificates are always in US dollars. The rates used are shown after upload and kept with each period's source.",
  ]) guide.addRow([line])
  guide.getRow(1).font = { bold: true, size: 13 }

  const buf = await wb.xlsx.writeBuffer()
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="covenant-inputs-template.xlsx"',
      "Cache-Control": "no-store",
    },
  })
}
