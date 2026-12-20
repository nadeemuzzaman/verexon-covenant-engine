import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type KpiTileProps = {
  label: string
  value: string
  /** Signed change in percent or points; null hides the change line. */
  delta?: number | null
  deltaSuffix?: string
  /** Whether a rising value is good ("up"), bad ("down"), or neutral. */
  favorable?: "up" | "down" | "neutral"
  footnote?: string
  href?: string
  /** Status shown as a pill (design spec section 10); default shows none. */
  tone?: "default" | "positive" | "warning" | "critical"
  /** How the figure is worked out, shown on hover. */
  definition?: string
}

const PILL: Record<Exclude<NonNullable<KpiTileProps["tone"]>, "default">, { text: string; className: string }> = {
  positive: { text: "On track", className: "border-positive/40 text-positive" },
  warning: { text: "Watch", className: "border-warning/50 text-warning" },
  critical: { text: "Breach", className: "border-negative/50 text-negative" },
}

/**
 * KPI tile per design spec section 10: label, value in the display face,
 * change line coloured by whether the move is favourable (with an arrow, so
 * it reads without colour), footnote, and a status pill when there is one.
 */
export function KpiTile({ label, value, delta, deltaSuffix = "% vs prior period", favorable = "up", footnote, href, tone = "default", definition }: KpiTileProps) {
  const showDelta = typeof delta === "number" && Number.isFinite(delta)
  const good = showDelta && favorable !== "neutral" ? (favorable === "up" ? delta! >= 0 : delta! <= 0) : null
  const pill = tone === "default" ? null : PILL[tone]
  const body = (
    <Card className={cn("h-full gap-0 py-0 transition-colors", href && "hover:border-gold")} title={definition}>
      <CardContent className="flex h-full flex-col gap-2 p-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[1px] text-muted-foreground">{label}</p>
          {pill && <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", pill.className)}>{pill.text}</span>}
        </div>
        <p className={cn("whitespace-nowrap font-heading font-medium leading-[1.1] tabular-nums text-text-primary", value.length > 9 ? "text-2xl" : "text-[32px]")}>{value}</p>
        {showDelta && (
          <p className="text-xs tabular-nums text-muted-foreground">
            <span className={cn("font-medium", good === null ? "" : good ? "text-positive" : "text-negative")}>
              {delta! > 0 ? "▲" : delta! < 0 ? "▼" : "■"} {Math.abs(delta!).toFixed(1)}
            </span>
            {deltaSuffix}
          </p>
        )}
        {footnote && <p className="mt-auto pt-1 text-xs text-muted-foreground">{footnote}</p>}
      </CardContent>
    </Card>
  )
  return href ? <Link href={href} className="block h-full">{body}</Link> : body
}
