import type { Metadata } from "next"
import Link from "next/link"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { ArrowRightIcon, ArrowUpRightIcon, CheckCircle2Icon, CircleIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/shared/page-header"
import { buildSuiteHome, isSuiteKey, SUITE_LABELS, updatedLabel, type SuiteHome, type SuiteKey, type Tone } from "@/platform-kit/suite-home"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { onboardingRows, pickSuite, type OnboardingRow } from "@/lib/suite-status"
import { APP_KEY, getActiveContext } from "@/lib/workspace"
import { cn } from "@/lib/utils"
import { switchCompanyAction } from "@/app/(dashboard)/suite-actions"

type Search = Promise<{ s?: string | string[] }>

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { s } = await searchParams
  const key = Array.isArray(s) ? s[0] : s
  return { title: isSuiteKey(key) ? SUITE_LABELS[key] : "Suite home" }
}

const HOME = "/dashboard"

const TONE: Record<Tone, { text: string; badge: string; value: string }> = {
  act: { text: "Act", badge: "border-negative/50 text-negative", value: "text-negative" },
  watch: { text: "Watch", badge: "border-warning/50 text-warning", value: "text-warning" },
  ok: { text: "OK", badge: "border-positive/40 text-positive", value: "text-positive" },
}

/** Opens another of the user's companies in Covenant Engine (the database checks membership). */
async function openCompany(formData: FormData) {
  "use server"
  const next = formData.get("next")
  await switchCompanyAction(String(formData.get("company") ?? ""), typeof next === "string" ? next : undefined)
}

const STEP_LINK = "inline-flex items-center gap-1 text-sm font-medium text-gold-text hover:underline dark:text-gold"

function StepAction({ row }: { row: OnboardingRow }) {
  const link = row.link
  if (!link) return null
  if (link.kind === "here") {
    return (
      <Link href={link.path} className={STEP_LINK}>
        Start<span className="sr-only">: {row.label}</span> <ArrowRightIcon aria-hidden className="size-3.5" />
      </Link>
    )
  }
  if (link.kind === "switch") {
    return (
      <form action={openCompany}>
        <input type="hidden" name="company" value={link.workspaceId} />
        <input type="hidden" name="next" value={link.path} />
        <button type="submit" className={STEP_LINK}>
          Switch and start<span className="sr-only">: {row.label} in {row.workspaceName}</span> <ArrowRightIcon aria-hidden className="size-3.5" />
        </button>
      </form>
    )
  }
  return (
    <a href={link.href} className={STEP_LINK}>
      Open {row.appName}<span className="sr-only">: {row.label}</span> <ArrowUpRightIcon aria-hidden className="size-3.5" />
    </a>
  )
}

function ToneBadge({ tone }: { tone: Tone }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE[tone].badge)}>{TONE[tone].text}</span>
}

/** The user's products in one suite, read for the signed-in user only; null on any error. */
async function loadSuiteHome(suite: SuiteKey, activeClientId: string): Promise<SuiteHome | null> {
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return null
    const { data, error } = await supabase.schema("platform").rpc("suite_status", { p_suite: suite })
    if (error) {
      console.error("[covenant-engine][suite] suite_status failed:", error.message)
      return null
    }
    const host = (await headers()).get("host") ?? ""
    return buildSuiteHome(data, suite, APP_KEY, host, [activeClientId])
  } catch (e) {
    console.error("[covenant-engine][suite] suite_status failed:", e instanceof Error ? e.message : e)
    return null
  }
}

export default async function SuitePage({ searchParams }: { searchParams: Search }) {
  const [{ s }, ctx] = await Promise.all([searchParams, getActiveContext()])
  if (!ctx) redirect("/pending")
  // A user with only this product never sees a suite home.
  if (ctx.suite.products.length === 0) redirect(HOME)
  const home = await loadSuiteHome(pickSuite(s, ctx.suite.groups), ctx.clientId)
  if (!home) redirect(HOME)
  const now = new Date()
  const onboarding = onboardingRows(home)

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title={home.label} description="Where each of your products stands, in one place. Each opens at its own address." />

      {onboarding && (
        <Card className="gap-0 py-0">
          <CardHeader className="pt-5 pb-3">
            <h2 className="text-sm font-medium">Get started</h2>
            <CardDescription>Each product shows its summary here once it has your figures.</CardDescription>
            <p className="text-xs font-medium text-muted-foreground">
              {onboarding.done} of {onboarding.total} products set up
            </p>
          </CardHeader>
          <CardContent className="p-0 pb-2">
            <ul>
              {onboarding.rows.map((r) => (
                <li key={r.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
                  <span
                    className={cn(
                      "mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      r.done ? "border-positive/40 text-positive" : "border-border text-muted-foreground",
                    )}
                  >
                    {r.done ? <CheckCircle2Icon aria-hidden className="size-3" /> : <CircleIcon aria-hidden className="size-3" />}
                    {r.done ? "Done" : "To do"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm font-medium", r.done && "text-muted-foreground")}>{r.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {r.appName} · {r.workspaceName}
                    </span>
                  </span>
                  <span className="mt-0.5 shrink-0">
                    <StepAction row={r} />
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {home.attention.length > 0 && (
        <Card className="gap-0 py-0">
          <CardHeader className="pt-5 pb-3">
            <h2 className="text-sm font-medium">Needs attention</h2>
            <CardDescription>Items marked act or watch by each product, most urgent first. Each opens the page it refers to.</CardDescription>
          </CardHeader>
          <CardContent className="p-0 pb-2">
            <ul>
              {home.attention.map((a, i) => (
                <li key={`${a.href}-${i}`}>
                  <a href={a.href} className="group flex items-start gap-3 px-4 py-2.5 hover:shadow-[inset_2px_0_0_var(--gold)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring">
                    <span className="mt-0.5"><ToneBadge tone={a.tone} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{a.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {a.appName} · {a.workspaceName}
                      </span>
                    </span>
                    <ArrowRightIcon aria-hidden className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <section aria-labelledby="suite-products" className="flex flex-col gap-3">
        <h2 id="suite-products" className="text-sm font-medium">Your products</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {home.cards.map((c) => {
            const href = c.current ? HOME : c.href
            const updated = updatedLabel(c.updatedAt, now)
            const openText = `Open ${c.appName}`
            const open = !c.current && c.appKey === APP_KEY ? (
              <form action={openCompany}>
                <input type="hidden" name="company" value={c.workspaceId} />
                <button type="submit" className="inline-flex items-center gap-1 text-sm font-medium text-gold-text hover:underline dark:text-gold">
                  Switch to this company<span className="sr-only">: {c.workspaceName}</span> <ArrowRightIcon aria-hidden className="size-3.5" />
                </button>
              </form>
            ) : c.current ? (
              <Link href={href} className="inline-flex items-center gap-1 text-sm font-medium text-gold-text hover:underline dark:text-gold">
                {openText} <ArrowRightIcon aria-hidden className="size-3.5" />
              </Link>
            ) : (
              <a href={href} className="inline-flex items-center gap-1 text-sm font-medium text-gold-text hover:underline dark:text-gold">
                {openText} <ArrowUpRightIcon aria-hidden className="size-3.5" />
              </a>
            )
            return (
              <Card key={`${c.appKey}-${c.workspaceId}`} className={cn("h-full gap-3", c.current && "ring-gold/60")}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle>
                        <h3 className="truncate font-heading text-base font-semibold">{c.appName}</h3>
                      </CardTitle>
                      <p className="truncate text-xs text-muted-foreground">{c.workspaceName}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {c.current && <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">You are here</span>}
                      {c.tone && <ToneBadge tone={c.tone} />}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4">
                  {c.headline ? (
                    <>
                      <p className="font-heading text-2xl font-medium leading-tight">{c.headline}</p>
                      {c.figures.length > 0 && (
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                          {c.figures.map((f) => (
                            <div key={f.label} className="min-w-0">
                              <dt className="text-xs text-muted-foreground">{f.label}</dt>
                              <dd className={cn("truncate text-sm font-medium tabular-nums", TONE[f.tone].value)}>
                                {f.value}
                                {f.tone !== "ok" && <span className="ml-1.5 text-[11px] font-normal">{TONE[f.tone].text}</span>}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Open {c.appName} to see its summary here.</p>
                  )}
                </CardContent>
                <CardFooter className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  {open}
                  {updated && <span className="text-xs text-muted-foreground">{updated}</span>}
                </CardFooter>
              </Card>
            )
          })}
        </div>
      </section>
    </div>
  )
}
