import { cn } from "@/lib/utils"

/** The Verexon Consultancy logo mark, on a white tile so it reads on light and dark backgrounds. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-[3px] ring-1 ring-black/5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, no optimisation needed */}
      <img src="/brand/verexon-mark.png" alt="Verexon Consultancy" className="size-full object-contain" />
    </span>
  )
}
