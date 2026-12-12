import Link from "next/link"
import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type KpiTileProps = {
  label: string
  value: string
  /** Signed change in percent or points; null hides the delta row. */
  delta?: number | null
  deltaSuffix?: string
  /** Whether a rising value is good ("up"), bad ("down"), or neutral. */
  favorable?: "up" | "down" | "neutral"
  footnote?: string
  href?: string
  tone?: "default" | "positive" | "warning" | "critical"
}

export function KpiTile({ label, value, delta, deltaSuffix = "% vs prior period", favorable = "up", footnote, href, tone = "default" }: KpiTileProps) {
  const showDelta = typeof delta === "number" && Number.isFinite(delta)
  const good = showDelta && favorable !== "neutral" ? (favorable === "up" ? delta! >= 0 : delta! <= 0) : null
  const body = (
    <Card
      className={cn(
        "h-full gap-0 py-0 transition-colors",
        href && "hover:border-primary/40",
        tone === "warning" && "border-warning/50",
        tone === "critical" && "border-negative/60",
        tone === "positive" && "border-positive/50"
      )}
    >
      <CardContent className="flex h-full flex-col gap-1.5 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
        {showDelta && (
          <p
            className={cn(
              "inline-flex items-center gap-1 text-xs font-medium tabular-nums",
              good === null ? "text-muted-foreground" : good ? "text-positive" : "text-negative"
            )}
          >
            {delta! > 0 ? <ArrowUpRightIcon className="size-3.5" /> : delta! < 0 ? <ArrowDownRightIcon className="size-3.5" /> : <MinusIcon className="size-3.5" />}
            {Math.abs(delta!).toFixed(1)}
            {deltaSuffix}
          </p>
        )}
        {footnote && <p className="mt-auto pt-1 text-xs text-muted-foreground">{footnote}</p>}
      </CardContent>
    </Card>
  )
  return href ? <Link href={href} className="block h-full">{body}</Link> : body
}
