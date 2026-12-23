import { describeRate, type DisplayCurrency } from "@/lib/display-currency"

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

/**
 * One quiet line under the top bar whenever figures are shown in a currency
 * other than US dollars, so every converted figure can be traced to its rate.
 */
export function DisplayCurrencyNote({ display }: { display: DisplayCurrency }) {
  if (display.unavailable) {
    return (
      <p className="mx-4 mb-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground" data-print-hide data-display-currency="USD">
        No exchange rate for {display.unavailable} is available today, so figures are shown in US dollars.
      </p>
    )
  }
  if (display.currency === "USD") return null
  return (
    <p className="mx-4 mb-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground" data-display-currency={display.currency}>
      Figures shown in {display.currency} at {describeRate(display)}
      {display.date ? ` (rate of ${fmtDate(display.date)}` : ""}
      {display.source ? `, ${display.source})` : display.date ? ")" : ""}. Figures are entered, tested and certified in US dollars, so every ratio and result is unchanged.
    </p>
  )
}
