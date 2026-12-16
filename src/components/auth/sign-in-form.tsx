"use client"

import { useFormSubmit } from "@/hooks/use-form-submit"
import { useActionState, useState } from "react"
import Link from "next/link"
import { Loader2Icon, MailIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { resendConfirmationAction, signInAction, signInLinkAction } from "@/app/(auth)/actions"
import { FormMessage } from "@/components/auth/form-message"
import { PasswordField } from "@/components/auth/password-field"

export function SignInForm({ next, passwordReset, linkExpired, emailConfirmed = false }: { next: string; passwordReset: boolean; linkExpired: boolean; emailConfirmed?: boolean }) {
  const [state, formAction, pending] = useActionState(signInAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(formAction, state)
  return (
    <>
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {emailConfirmed && !state?.error && <FormMessage tone="success">Your email is confirmed. Sign in to open your workspace.</FormMessage>}
      {passwordReset && !state?.error && <FormMessage tone="success">Password updated. Sign in with your new password.</FormMessage>}
      {linkExpired && !state?.error && <FormMessage tone="error">That link has expired or was already used. Request a new one from Forgot password.</FormMessage>}
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Work email</label>
        <InputGroup>
          <InputGroupAddon>
            <MailIcon className="size-4 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput id="email" name="email" type="email" defaultValue={state?.values?.email} autoComplete="email" placeholder="you@company.com" required />
        </InputGroup>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="password" className="text-sm font-medium">Password</label>
          <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">Forgot password?</Link>
        </div>
        <PasswordField id="password" name="password" autoComplete="current-password" />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Sign in
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/sign-up" className="font-medium text-foreground underline-offset-2 hover:underline">Create a workspace</Link>
      </p>
    </form>
    {state?.unconfirmedEmail && <ResendConfirmation email={state.unconfirmedEmail} />}
    <SignInLink next={next} />
    </>
  )
}

export function ResendConfirmation({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(resendConfirmationAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(formAction, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-3 space-y-2">
      <input type="hidden" name="email" value={email} />
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {state?.success && <FormMessage tone="success">{state.success}</FormMessage>}
      <Button type="submit" variant="outline" size="sm" className="w-full" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Resend confirmation email
      </Button>
    </form>
  )
}

/** Passwordless sign-in for an existing account: a one-time link sent by email. */
function SignInLink({ next }: { next: string }) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(signInLinkAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(formAction, state)
  if (!open) {
    return (
      <div className="mt-4 text-center">
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setOpen(true)}>
          Email me a sign-in link instead
        </Button>
      </div>
    )
  }
  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-4 space-y-3 rounded-lg border p-4">
      <input type="hidden" name="next" value={next} />
      <p className="text-sm font-medium">Sign in with an email link</p>
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {state?.success && <FormMessage tone="success">{state.success}</FormMessage>}
      <InputGroup>
        <InputGroupAddon>
          <MailIcon className="size-4 text-muted-foreground" />
        </InputGroupAddon>
        <InputGroupInput aria-label="Work email for sign-in link" name="email" type="email" defaultValue={state?.values?.email} autoComplete="email" placeholder="you@company.com" required />
      </InputGroup>
      <Button type="submit" variant="outline" className="w-full" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Send sign-in link
      </Button>
    </form>
  )
}
