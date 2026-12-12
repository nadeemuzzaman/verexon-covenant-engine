"use client"

import { useActionState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { updatePasswordAction } from "@/app/(auth)/actions"
import { FormMessage } from "@/components/auth/form-message"
import { PasswordField } from "@/components/auth/password-field"

export function UpdatePasswordForm({ redirectTo = "/dashboard" }: { redirectTo?: string }) {
  const [state, formAction, pending] = useActionState(updatePasswordAction, undefined)
  const router = useRouter()
  useEffect(() => {
    if (state?.success) {
      const t = setTimeout(() => router.push(redirectTo), 1200)
      return () => clearTimeout(t)
    }
  }, [state, router, redirectTo])
  return (
    <form action={formAction} className="space-y-4">
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {state?.success && <FormMessage tone="success">{state.success}</FormMessage>}
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium">New password</label>
        <PasswordField id="password" name="password" autoComplete="new-password" />
      </div>
      <div>
        <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium">Confirm new password</label>
        <PasswordField id="confirm" name="confirm" autoComplete="new-password" />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Update password
      </Button>
    </form>
  )
}
