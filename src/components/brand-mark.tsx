import { cn } from "@/lib/utils"

/** The Verexon mark: a gold tile with an ascending ledger line. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex aspect-square shrink-0 items-center justify-center rounded-lg bg-[#c8a55a] text-[#0a0d12]", className)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="size-[55%]" aria-hidden>
        <path d="M4 19h16" />
        <path d="M5 15.5 10 10l3.5 3L19 6.5" />
        <path d="M15 6.5h4v4" />
      </svg>
    </span>
  )
}
