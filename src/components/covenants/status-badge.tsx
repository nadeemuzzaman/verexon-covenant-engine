import { STATUS_LABEL } from "@/lib/covenants/engine-labels"
import { STATUS_TONE } from "@/lib/covenants/format"
import type { TestStatus } from "@/lib/covenants/types"
import { cn } from "@/lib/utils"

export function StatusBadge({
  status,
  projected,
  provisional,
  remediedAt,
  className,
}: {
  status: TestStatus
  projected?: boolean
  /** COV-46: the breach was deemed remedied at this later test date. */
  remediedAt?: string | null
  /** Reasons the result is provisional (inputs with unreviewed warnings). */
  provisional?: string[]
  className?: string
}) {
  const isProvisional = !!provisional?.length && status !== "upcoming" && status !== "not_available"
  return (
    <span
      className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", STATUS_TONE[status], className)}
      title={isProvisional ? `Provisional: ${provisional!.join(" ")}` : undefined}
    >
      {STATUS_LABEL[status]}
      {projected && status !== "upcoming" && <span className="font-normal opacity-80">· projected</span>}
      {status === "breach" && remediedAt && <span className="font-normal opacity-80" data-deemed-remedied>· deemed remedied {remediedAt}</span>}
      {isProvisional && <span className="font-normal opacity-80">· provisional</span>}
    </span>
  )
}

export function SampleBadge() {
  return <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Sample data</span>
}
