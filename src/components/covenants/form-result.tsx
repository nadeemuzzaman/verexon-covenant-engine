import { AlertCircleIcon, CheckCircle2Icon } from "lucide-react"
import type { ActionResult } from "@/lib/actions-util"
import { cn } from "@/lib/utils"

export function FormResult({ state, className }: { state: ActionResult | undefined | null; className?: string }) {
  if (!state) return null
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        state.ok ? "border-positive/30 bg-positive/10 text-positive" : "border-negative/30 bg-negative/10 text-negative",
        className,
      )}
    >
      <p className="flex items-start gap-2">
        {state.ok ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0" /> : <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />}
        <span>{state.message}</span>
      </p>
      {state.details && state.details.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-10 text-xs text-foreground/80">
          {state.details.slice(0, 30).map((d, i) => (
            <li key={i}>{d}</li>
          ))}
          {state.details.length > 30 && <li>and {state.details.length - 30} more</li>}
        </ul>
      )}
    </div>
  )
}

export function Field({ label, hint, htmlFor, children, className }: { label: string; hint?: string; htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export const selectCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30"

export const textareaCls =
  "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
