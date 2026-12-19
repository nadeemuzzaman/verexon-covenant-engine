import { cn } from "@/lib/utils"

/** The Verexon winged compass mark: its own bronze artwork on a transparent ground, never recoloured. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex aspect-square shrink-0 items-center justify-center", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, no optimisation needed */}
      <img src="/brand/verexon-mark-transparent.png" alt="Verexon Consultancy" className="size-full object-contain" />
    </span>
  )
}
