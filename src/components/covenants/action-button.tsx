"use client"

import { useState, useTransition } from "react"
import { Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { ActionResult } from "@/lib/actions-util"
import { FormResult } from "./form-result"

/** A button that runs a server action, asks to confirm first when told to, and shows the result. */
export function ActionButton({
  action,
  label,
  confirm,
  variant = "outline",
  size = "sm",
  icon,
}: {
  action: () => Promise<ActionResult>
  label: string
  confirm?: string
  variant?: "default" | "outline" | "destructive" | "ghost" | "secondary"
  size?: "sm" | "default" | "xs"
  icon?: React.ReactNode
}) {
  const [pending, start] = useTransition()
  const [result, setResult] = useState<ActionResult | null>(null)
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return
          start(async () => {
            try {
              setResult(await action())
            } catch (e) {
              // A redirect from the action surfaces here as a navigation; anything else is an error.
              if (e && typeof e === "object" && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e
              setResult({ ok: false, message: e instanceof Error ? e.message : "Something went wrong." })
            }
          })
        }}
      >
        {pending ? <Loader2Icon className="size-3.5 animate-spin" /> : icon}
        {label}
      </Button>
      {result && <FormResult state={result} />}
    </div>
  )
}
