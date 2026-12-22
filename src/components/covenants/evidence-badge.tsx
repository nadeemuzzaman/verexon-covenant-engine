import { EVIDENCE, type EvidenceGrade } from "@/lib/trust/evidence"
import { cn } from "@/lib/utils"

const TONE: Record<EvidenceGrade, string> = {
  documented: "border-positive/40 text-positive",
  stated: "border-line text-muted-foreground",
  inference: "border-chart-1/50 text-chart-1",
}

/** Small grade chip with the meaning on hover (shared Verexon evidence scale, P12). */
export function EvidenceBadge({ grade, className }: { grade: EvidenceGrade; className?: string }) {
  const e = EVIDENCE[grade]
  return (
    <span title={`${e.label}: ${e.meaning}`} className={cn("inline-flex items-center rounded-full border px-1.5 py-px text-[10px] font-medium leading-4", TONE[grade], className)}>
      {e.label}
    </span>
  )
}
