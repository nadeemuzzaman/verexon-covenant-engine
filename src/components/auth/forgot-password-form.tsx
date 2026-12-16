"use client"

import { useFormSubmit } from "@/hooks/use-form-submit"
import { useActionState } from "react"
import Link from "next/link"
import { Loader2Icon, MailIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { forgotPasswordAction } from "@/app/(auth)/actions"
import { FormMessage } from "@/components/auth/form-message"

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(forgotPasswordAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(formAction, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {state?.success && <FormMessage tone="success">{state.success}</FormMessage>}
      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Work email</label>
        <InputGroup>
          <InputGroupAddon>
            <MailIcon className="size-4 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput id="email" name="email" type="email" autoComplete="email" required />
        </InputGroup>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Send reset link
      </Button>
      <p className="text-center text-sm">
        <Link href="/sign-in" className="text-muted-foreground hover:text-foreground">Back to sign in</Link>
      </p>
    </form>
  )
}
