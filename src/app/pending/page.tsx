import type { Metadata } from "next"
import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowRightLeftIcon, ClockIcon, LogOutIcon, RotateCwIcon, ShieldAlertIcon } from "lucide-react"
import { AuthShell } from "@/components/auth/auth-shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { signOutAction } from "@/app/(auth)/actions"
import { requireUser } from "@/lib/supabase/auth"
import { getWorkspaceContext } from "@/lib/workspace"
import { statusPage } from "@/lib/entitlement"
import { PLAN_UNKNOWN_MESSAGE } from "@/platform-kit/plan"
import { switchCompanyAction } from "@/app/(dashboard)/suite-actions"

async function openCompany(formData: FormData) {
  "use server"
  await switchCompanyAction(String(formData.get("company") ?? ""))
}

export const metadata: Metadata = { title: "Account status" }

export default async function PendingPage() {
  await requireUser()
  const ctx = await getWorkspaceContext()
  const page = ctx ? statusPage({ status: ctx.profile.status, entitled: ctx.entitled, planUnknown: ctx.planUnknown }) : null
  if (!ctx || !page) redirect("/dashboard")
  const platform = ctx.platform

  const suspended = page === "suspended"
  const notInPlan = page === "not_in_plan"
  const planUnknown = page === "plan_unknown"
  const Icon = suspended || notInPlan || planUnknown ? ShieldAlertIcon : ClockIcon

  return (
    <AuthShell
      title={
        suspended
          ? "Access paused"
          : notInPlan
            ? "Covenant Engine isn't part of your plan"
            : planUnknown
              ? "Checking your plan"
              : "Your workspace is almost ready"
      }
      subtitle={
        suspended
          ? "Access to this account has been paused by Verexon. Your data is kept safe and nothing has been deleted."
          : notInPlan
            ? ctx.holdingElsewhere.length > 0
              ? `${ctx.clientName}'s plan doesn't include Covenant Engine. Open it in a company that has it, or write to us to add it here.`
              : "Your account is active, but your plan doesn't include Covenant Engine yet. Write to us and we'll add it."
            : planUnknown
              ? PLAN_UNKNOWN_MESSAGE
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
        {notInPlan && ctx.holdingElsewhere.length > 0 && (
          <div className="space-y-2" data-plan-switch>
            <p className="text-sm font-medium">Covenant Engine is on the plan of:</p>
            {ctx.holdingElsewhere.map((w) => (
              <form key={w.id} action={openCompany}>
                <input type="hidden" name="company" value={w.id} />
                <Button type="submit" className="w-full justify-between">
                  <span className="truncate">Open in {w.name}</span>
                  <ArrowRightLeftIcon aria-hidden className="size-4" />
                </Button>
              </form>
            ))}
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Questions? Write to{" "}
          <a className="font-medium text-foreground underline-offset-2 hover:underline" href={`mailto:${platform.supportEmail}`}>
            {platform.supportEmail}
          </a>
          .
        </p>
        {planUnknown && (
          <Link href="/dashboard" prefetch={false} className={cn(buttonVariants(), "w-full")}>
            <RotateCwIcon className="size-4" /> Try again
          </Link>
        )}
        <form action={signOutAction}>
          <Button type="submit" variant="outline" className="w-full">
            <LogOutIcon className="size-4" /> Sign out
          </Button>
        </form>
      </div>
    </AuthShell>
  )
}
