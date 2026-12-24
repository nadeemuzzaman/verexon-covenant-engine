"use client"

import { useActionState, useState } from "react"
import Link from "next/link"
import { Building2Icon, CheckIcon, Loader2Icon, MailCheckIcon, MailIcon, UserIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { resendConfirmationAction, signUpAction } from "@/app/(auth)/actions"
import { FormMessage } from "@/components/auth/form-message"
import { TurnstileField } from "@/components/auth/turnstile-field"
import { PasswordField } from "@/components/auth/password-field"
import { cn } from "@/lib/utils"

function TextField({
  id,
  label,
  icon: Icon,
  ...props
}: { id: string; label: string; icon: React.ComponentType<{ className?: string }> } & React.ComponentProps<typeof InputGroupInput>) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <InputGroup>
        <InputGroupAddon>
          <Icon className="size-4 text-muted-foreground" />
        </InputGroupAddon>
        <InputGroupInput id={id} name={id} required {...props} />
      </InputGroup>
    </div>
  )
}

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1.5", ok ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
      {ok ? <CheckIcon className="size-3" /> : <XIcon className="size-3" />}
      {children}
    </li>
  )
}

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(signUpAction, undefined)
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")

  if (state?.success) return <CheckInbox email={state.success} />
  const v = state?.values ?? {}

  return (
    <form action={formAction} className="space-y-4" onSubmit={() => { setPassword(""); setConfirm("") }} onInput={(e) => {
      const t = e.target as HTMLInputElement
      if (t.name === "password") setPassword(t.value)
      if (t.name === "confirm") setConfirm(t.value)
    }}>
      {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="fullName" label="Full name" icon={UserIcon} defaultValue={v.fullName} autoComplete="name" placeholder="Jane Doe" maxLength={120} />
        <TextField id="company" label="Company" icon={Building2Icon} defaultValue={v.company} autoComplete="organization" placeholder="Acme Inc." maxLength={120} />
      </div>
      <TextField id="email" label="Work email" icon={MailIcon} defaultValue={v.email} type="email" autoComplete="email" placeholder="you@company.com" maxLength={254} />
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
        <PasswordField id="password" name="password" autoComplete="new-password" />
        <ul className="mt-2 grid grid-cols-2 gap-1 text-xs">
          <Rule ok={password.length >= 12}>At least 12 characters</Rule>
          <Rule ok={password.length > 0 && password === confirm}>Passwords match</Rule>
        </ul>
      </div>
      <div>
        <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium">Confirm password</label>
        <PasswordField id="confirm" name="confirm" autoComplete="new-password" />
      </div>
      {/* Left empty by people; see signUpAction. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <TurnstileField />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Create workspace
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        By creating a workspace you confirm you&apos;re authorised to share your company&apos;s financial data with it.
      </p>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-foreground underline-offset-2 hover:underline">Sign in</Link>
      </p>
    </form>
  )
}

function CheckInbox({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(resendConfirmationAction, undefined)
  const real = email.includes("@")
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-emerald-500/10">
          <MailCheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="text-sm">
          <p className="font-medium">Check your inbox</p>
          <p className="mt-1 text-muted-foreground">
            {real ? <>We sent a confirmation link to <span className="font-medium text-foreground">{email}</span>. </> : null}
            Open it to activate your workspace. The link works once and expires in 24 hours.
          </p>
        </div>
      </div>
      {real && (
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="email" value={email} />
          {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
          {state?.success && <FormMessage tone="success">{state.success}</FormMessage>}
          <Button type="submit" variant="outline" className="w-full" disabled={pending}>
            {pending && <Loader2Icon className="size-4 animate-spin" />}
            Resend the email
          </Button>
        </form>
      )}
      <p className="text-center text-sm text-muted-foreground">
        Confirmed already?{" "}
        <Link href="/sign-in" className="font-medium text-foreground underline-offset-2 hover:underline">Sign in</Link>
      </p>
    </div>
  )
}
