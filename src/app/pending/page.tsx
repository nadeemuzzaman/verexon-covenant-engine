import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { ClockIcon, LogOutIcon, ShieldAlertIcon } from "lucide-react"
import { AuthShell } from "@/components/auth/auth-shell"
import { Button } from "@/components/ui/button"
import { signOutAction } from "@/app/(auth)/actions"
import { requireUser } from "@/lib/supabase/auth"
import { getWorkspaceContext } from "@/lib/workspace"

export const metadata: Metadata = { title: "Account status" }

export default async function PendingPage() {
  await requireUser()
  const ctx = await getWorkspaceContext()
  if (!ctx || (ctx.profile.status === "active" && ctx.entitled)) redirect("/dashboard")
  const platform = ctx.platform

  const suspended = ctx.profile.status === "suspended"
  const notInPlan = !suspended && ctx.profile.status === "active" && !ctx.entitled
  const Icon = suspended || notInPlan ? ShieldAlertIcon : ClockIcon

  return (
    <AuthShell
      title={suspended ? "Access paused" : notInPlan ? "Covenant Engine isn't part of your plan" : "Your workspace is almost ready"}
      subtitle={
        suspended
          ? "Access to this account has been paused by Verexon. Your data is kept safe and nothing has been deleted."
          : notInPlan
            ? "Your account is active, but your plan doesn't include Covenant Engine yet. Write to us and we'll add it."
            : "Your email is confirmed. Verexon reviews each new workspace before it opens; you'll be able to sign in as soon as it's approved."
      }
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3 rounded-lg border p-4 text-sm">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-amber-500/10">
            <Icon className="size-4 text-amber-600 dark:text-amber-400" />
          </div>
          <dl className="grid grid-cols-[88px_1fr] gap-y-1">
            <dt className="text-muted-foreground">Company</dt>
            <dd className="font-medium">{ctx.clientName}</dd>
            <dt className="text-muted-foreground">Signed in as</dt>
            <dd className="font-medium break-all">{ctx.profile.email}</dd>
          </dl>
        </div>
        <p className="text-sm text-muted-foreground">
          Questions? Write to{" "}
          <a className="font-medium text-foreground underline-offset-2 hover:underline" href={`mailto:${platform.supportEmail}`}>
            {platform.supportEmail}
          </a>
          .
        </p>
        <form action={signOutAction}>
          <Button type="submit" variant="outline" className="w-full">
            <LogOutIcon className="size-4" /> Sign out
          </Button>
        </form>
      </div>
    </AuthShell>
  )
}
