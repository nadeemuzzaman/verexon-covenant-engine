import type { Metadata } from "next"
import Link from "next/link"
import { MailIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/shared/page-header"
import { METRIC_LIST } from "@/lib/covenants/metrics"
import { STATUS_LABEL } from "@/lib/covenants/engine"
import { getActiveContext } from "@/lib/workspace"

export const metadata: Metadata = { title: "Definitions and help" }

const STEPS = [
  { title: "1. Add the facility", body: "On Facilities and covenants, add each loan: lender, type, commitment, amount outstanding and maturity." },
  { title: "2. Add its covenants", body: "Pick each covenant from the library, enter the threshold, the test frequency and the first test date, and copy the agreement's own definition and clause number. Add step-downs where the threshold tightens over time." },
  { title: "3. Enter the figures", body: "On Financial inputs, download the template, fill one column per period and upload it, or import your statements from CFO Suite. Projections can be entered too, for early warning." },
  { title: "4. Review what is flagged", body: "Every period is checked for missing figures, sign flips, implausible jumps and similar problems. Nothing is corrected for you. Review each flag and note what you checked." },
  { title: "5. Prepare and sign off the certificate", body: "On Compliance certificates, prepare a certificate for a facility and test date. It freezes the results; it is then reviewed and approved by the workspace owner, and printed." },
]

const STATUS_HELP: Record<keyof typeof STATUS_LABEL, string> = {
  pass: "Inside the covenant, with more headroom than the watch buffer.",
  watch: "Inside the covenant, but with less headroom than the watch buffer.",
  breach: "Outside the covenant on the test date.",
  waived: "A breach for which a waiver has been recorded.",
  cured: "A breach put right by an equity cure permitted under the agreement.",
  not_available: "The test date has passed but the figures needed aren't in the workspace, or one of them has a sign that needs checking.",
  upcoming: "The test date is in the future and there are no figures for it yet.",
}

export default async function HelpPage() {
  const ctx = await getActiveContext()
  const support = ctx?.platform.supportEmail ?? "nadeem@verexonconsultancy.com"
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title="Definitions and help" description="How covenants are calculated, what each status means and how to get from figures to a signed certificate." />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Covenant library</CardTitle>
          <CardDescription>
            Starting-point definitions used for the calculation, not a standard every agreement follows. Facility agreements define their own terms (the usual differences are listed under each formula); record the agreement&apos;s wording on each covenant, enter the differences as adjustments, and check that the two agree before a certificate is delivered.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Covenant</TableHead>
                <TableHead>Test</TableHead>
                <TableHead>Calculation</TableHead>
                <TableHead className="pr-4">Typical range (guidance only)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {METRIC_LIST.map((m) => (
                <TableRow key={m.key}>
                  <TableCell className="pl-4 align-top">
                    <p className="font-medium">{m.name}</p>
                    <p className="max-w-xs whitespace-normal text-xs text-muted-foreground">{m.purpose}</p>
                  </TableCell>
                  <TableCell className="align-top">{m.operator === "max" ? "Maximum" : "Minimum"}</TableCell>
                  <TableCell className="max-w-md whitespace-normal align-top text-sm">
                    {m.formula}
                    {m.usuallyDiffers && <p className="mt-1 text-xs text-muted-foreground">Agreements usually differ: {m.usuallyDiffers}</p>}
                  </TableCell>
                  <TableCell className="max-w-xs whitespace-normal pr-4 align-top text-sm text-muted-foreground">{m.typical}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">How the figures are built</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            <p><span className="font-medium text-foreground">Last twelve months (LTM).</span> Earnings and cash flows are summed over the twelve months ending on the test date. Monthly, quarterly, half-year and annual periods can be mixed; no month is ever counted twice. If any month is missing, the test says which period is needed rather than guessing.</p>
            <p><span className="font-medium text-foreground">Balances</span> (debt, cash, current assets and liabilities, equity) are taken at the test date.</p>
            <p><span className="font-medium text-foreground">Adjusted EBITDA</span> is reported EBITDA plus the adjustments you record as permitted by the facility. Adjustments above 25% of EBITDA are flagged.</p>
            <p><span className="font-medium text-foreground">Blank is never zero.</span> A blank figure makes the test unavailable. Enter 0 where there truly was nothing.</p>
            <p><span className="font-medium text-foreground">Signs are checked, never assumed.</span> Outflows (interest, principal, leases, tax, capex) are entered as positive numbers. A negative interest, debt service, debt or current liabilities figure holds the test back with a note to check the sign, so a sign flip in an export can never read as compliant.</p>
            <p><span className="font-medium text-foreground">Other currencies.</span> Tests and certificates are in US dollars. A sheet in another currency is converted on upload: Gulf currencies pegged to the dollar at their peg, others at the rates in the sheet (average rate for profit and loss, closing rate for balances). The rates used are kept with each period.</p>
            <p><span className="font-medium text-foreground">Headroom</span> is how far the result is from the threshold, as a share of the threshold. <span className="font-medium text-foreground">Cushion</span> is how much the main driver (usually EBITDA) could fall before a breach.</p>
            <p><span className="font-medium text-foreground">Equity cures</span> are added to EBITDA for earnings-based tests, and to cash or equity for balance tests, only where the covenant allows cures and within the number permitted.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Statuses</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {(Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]).map((k) => (
              <div key={k} className="grid grid-cols-[110px_1fr] gap-3">
                <span className="font-medium">{STATUS_LABEL[k]}</span>
                <span className="text-muted-foreground">{STATUS_HELP[k]}</span>
              </div>
            ))}
            <p className="pt-2 text-xs text-muted-foreground">Results that use projected figures are labelled Projected and are never used on a certificate. Results that rest on figures with a review point still open are labelled Provisional until someone reviews those figures on Financial inputs.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">From figures to a signed certificate</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s) => (
            <div key={s.title} className="space-y-1">
              <p className="text-sm font-medium">{s.title}</p>
              <p className="text-sm text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Important</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>Covenant Engine calculates covenants from the figures and definitions entered in this workspace. It does not give legal, accounting or tax advice, and it does not interpret your facility agreement. Typical ranges are market guidance only. Have the agreement&apos;s definitions checked, and check every certificate against the agreement, before it is delivered to a lender.</p>
          <p className="flex items-center gap-2">
            <MailIcon className="size-4" />
            Questions or a definition the library doesn&apos;t cover:{" "}
            <Link className="font-medium text-foreground underline-offset-2 hover:underline" href={`mailto:${support}`}>{support}</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
