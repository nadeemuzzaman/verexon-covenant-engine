"use client"

import { LocalTime } from "@/components/local-time"
import { useFormSubmit } from "@/hooks/use-form-submit"
import { useActionState, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import {
  Building2Icon,
  CheckCircle2Icon,
  CircleDashedIcon,
  GlobeIcon,
  KeyboardIcon,
  LayersIcon,
  Loader2Icon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  PaletteIcon,
  ShieldCheckIcon,
  SunIcon,
  UserIcon,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { PageHeader } from "@/components/shared/page-header"
import { UpdatePasswordForm } from "@/components/auth/update-password-form"
import { signOutAction } from "@/app/(auth)/actions"
import {
  updateAppSettingsAction,
  updatePlatformSettingsAction,
  updateProfileAction,
  updateWorkspaceSettingsAction,
  type SettingsFormState,
} from "@/app/(dashboard)/settings/actions"
import { UNIT_OPTIONS, makeMoneyFormatters, type DisplayUnits } from "@/lib/format-prefs"
import { CURRENCIES } from "@/lib/currencies"
import { cn } from "@/lib/utils"
import { APPEARANCE_KEY, applyAppearance, parseAppearance, type Appearance, type Density, type ReduceMotion } from "@/lib/appearance"

const subscribe = () => () => {}

export type WorkspaceStatus = { label: string; ok: boolean; detail: string }

type AccountInfo = { email: string; fullName: string; lastSignIn: string | null; createdAt: string | null; role: string | null }
type WorkspaceInfo = {
  company: string
  canEdit: boolean
  units: DisplayUnits
  /** Saved display currency and its factor from US dollars today. */
  displayCurrency: string
  displayFactor: number
  fiscalYearEndMonth: number
  perspective: "borrower" | "lender"
  watchBufferPct: number | null
  signatoryName: string | null
  signatoryTitle: string | null
}
export type AppSettings = { defaultWatchBufferPct: number; requireInputReview: boolean; certificateDisclaimer: string }
export type PlatformSettings = { productName: string; supportEmail: string; requireApproval: boolean }

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

type TabId = "account" | "appearance" | "workspace" | "app" | "platform" | "shortcuts" | "status"

const fmtDate = (d: string | null) => (d ? <LocalTime iso={d} /> : "Not yet")

function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

const selectCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30"

function SaveBar({ state, pending, disabled }: { state: SettingsFormState; pending: boolean; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <Button type="submit" size="sm" disabled={pending || disabled}>
        {pending && <Loader2Icon className="size-3.5 animate-spin" />}
        Save changes
      </Button>
      {state?.error && <span className="text-sm text-negative">{state.error}</span>}
      {state?.success && <span className="text-sm text-positive">{state.success}</span>}
    </div>
  )
}

function LayerNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{children}</p>
}

/* ----------------------------------------------------------------------------- Account */

function AccountTab({ account }: { account: AccountInfo }) {
  const [state, action, pending] = useActionState(updateProfileAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Your profile</CardTitle>
          <CardDescription>Your name appears in the header and on the certificates you prepare, review or approve.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
            <Field label="Full name" htmlFor="fullName">
              <Input id="fullName" name="fullName" defaultValue={account.fullName} maxLength={120} required />
            </Field>
            <SaveBar state={state} pending={pending} />
          </form>
          <dl className="grid grid-cols-[120px_1fr] gap-y-2 border-t pt-4 text-sm">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium break-all">{account.email}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd className="capitalize">{account.role ?? "None"}</dd>
            <dt className="text-muted-foreground">Last sign-in</dt>
            <dd>{fmtDate(account.lastSignIn)}</dd>
            <dt className="text-muted-foreground">Member since</dt>
            <dd>{fmtDate(account.createdAt)}</dd>
          </dl>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm">
              <LogOutIcon className="size-3.5" /> Sign out
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Change password</CardTitle>
            <CardDescription>At least 12 characters</CardDescription>
          </CardHeader>
          <CardContent>
            <UpdatePasswordForm redirectTo="/settings" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------------------- Appearance (user layer) */

function Choice<T extends string>({
  value,
  current,
  label,
  hint,
  icon: Icon,
  onPick,
}: {
  value: T
  current: T | undefined
  label: string
  hint?: string
  icon?: React.ComponentType<{ className?: string }>
  onPick: (v: T) => void
}) {
  const active = current === value
  return (
    <button
      type="button"
      onClick={() => onPick(value)}
      aria-pressed={active}
      className={cn(
        "flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted",
        active ? "border-primary ring-1 ring-primary" : "text-muted-foreground"
      )}
    >
      <span className="flex items-center gap-2 font-medium text-foreground">
        {Icon && <Icon className="size-4" />}
        {label}
      </span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </button>
  )
}

function readAppearance(): string {
  return window.localStorage.getItem(APPEARANCE_KEY) ?? ""
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  const mounted = useSyncExternalStore(subscribe, () => true, () => false)
  const raw = useSyncExternalStore(subscribeAppearance, readAppearance, () => "")
  const prefs = parseAppearance(raw)
  const save = (next: Appearance) => {
    window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next))
    applyAppearance(next)
    window.dispatchEvent(new Event(APPEARANCE_EVENT))
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-sm">Theme</CardTitle>
          <CardDescription>Dark is the default. Light suits screens shown to a lender or printed.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3">
          <Choice value="dark" current={mounted ? theme : undefined} label="Dark" icon={MoonIcon} onPick={setTheme} />
          <Choice value="light" current={mounted ? theme : undefined} label="Light" icon={SunIcon} onPick={setTheme} />
          <Choice value="system" current={mounted ? theme : undefined} label="Match system" icon={MonitorIcon} onPick={setTheme} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Density</CardTitle>
          <CardDescription>How much space tables and cards use.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          <Choice value="comfortable" current={mounted ? prefs.density : undefined} label="Comfortable" hint="More space between rows" onPick={(density: Density) => save({ ...prefs, density })} />
          <Choice value="compact" current={mounted ? prefs.density : undefined} label="Compact" hint="More rows on screen" onPick={(density: Density) => save({ ...prefs, density })} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Reduce motion</CardTitle>
          <CardDescription>Turns off transitions and animations in menus, panels and dialogs.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3">
          <Choice value="system" current={mounted ? prefs.reduceMotion : undefined} label="Match system" onPick={(reduceMotion: ReduceMotion) => save({ ...prefs, reduceMotion })} />
          <Choice value="on" current={mounted ? prefs.reduceMotion : undefined} label="On" onPick={(reduceMotion: ReduceMotion) => save({ ...prefs, reduceMotion })} />
          <Choice value="off" current={mounted ? prefs.reduceMotion : undefined} label="Off" onPick={(reduceMotion: ReduceMotion) => save({ ...prefs, reduceMotion })} />
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground lg:col-span-2">Saved in this browser for your account. Other people in your workspace keep their own choices.</p>
    </div>
  )
}

const APPEARANCE_EVENT = "verexon-appearance-change"
function subscribeAppearance(cb: () => void) {
  window.addEventListener(APPEARANCE_EVENT, cb)
  window.addEventListener("storage", cb)
  return () => {
    window.removeEventListener(APPEARANCE_EVENT, cb)
    window.removeEventListener("storage", cb)
  }
}

/* ----------------------------------------------------------------------------- Workspace (client layer) */

function WorkspaceTab({ workspace, appDefaults }: { workspace: WorkspaceInfo; appDefaults: AppSettings }) {
  const [state, action, pending] = useActionState(updateWorkspaceSettingsAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [units, setUnits] = useState<DisplayUnits>(workspace.units)
  const [currency, setCurrency] = useState<string>(workspace.displayCurrency)
  const savedCurrency = currency === workspace.displayCurrency
  const preview = makeMoneyFormatters(savedCurrency ? { units, currency, factor: workspace.displayFactor } : { units })
  const ro = !workspace.canEdit
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <LayerNote>
        These settings apply to {workspace.company} only, in Covenant Engine and in CFO Suite. {ro ? "Only the workspace owner can change them." : "Blank fields use the Covenant Engine defaults shown in grey."}
      </LayerNote>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Company and reporting</CardTitle>
            <CardDescription>How figures are labelled and shown on every page and certificate.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Company name" htmlFor="company">
              <Input id="company" name="company" defaultValue={workspace.company} maxLength={120} required readOnly={ro} />
            </Field>
            <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span className="text-muted-foreground">Reporting currency</span>
              <span className="font-medium">US dollar ($)</span>
            </div>
            <Field
              label="Show figures in"
              htmlFor="displayCurrency"
              hint="Converted from US dollars at the latest daily rate, shown on every page. Tests and certificates stay in US dollars. Shared with CFO Suite."
            >
              <select id="displayCurrency" name="displayCurrency" className={selectCls} value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={ro}>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Figures in tables" htmlFor="units" hint={UNIT_OPTIONS.find((u) => u.value === units)?.hint}>
              <select id="units" name="units" className={selectCls} value={units} onChange={(e) => setUnits(e.target.value as DisplayUnits)} disabled={ro}>
                {UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Fiscal year ends" htmlFor="fiscalYearEndMonth" hint="Shared with CFO Suite.">
              <select id="fiscalYearEndMonth" name="fiscalYearEndMonth" className={selectCls} defaultValue={String(workspace.fiscalYearEndMonth)} disabled={ro}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <div className="rounded-md border px-3 py-2 text-sm">
              <span className="text-muted-foreground">Preview: </span>
              <span className="font-medium tabular-nums">{preview.fmtCurrency(1234567)}</span>
              <span className="text-muted-foreground"> in tables, </span>
              <span className="font-medium tabular-nums">{preview.fmtCurrencyCompact(1234567)}</span>
              <span className="text-muted-foreground"> in summaries{savedCurrency ? "" : ". The new currency shows after you save."}</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Covenant monitoring</CardTitle>
            <CardDescription>How this workspace uses Covenant Engine.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Perspective" htmlFor="perspective" hint="Borrower: your own company's facilities. Lender: a portfolio of borrowers you monitor.">
              <select id="perspective" name="perspective" className={selectCls} defaultValue={workspace.perspective} disabled={ro}>
                <option value="borrower">Borrower (our own facilities)</option>
                <option value="lender">Lender or investor (a portfolio of borrowers)</option>
              </select>
            </Field>
            <Field label="Watch buffer (%)" htmlFor="watchBufferPct" hint="A test inside its covenant but with less headroom than this is flagged Watch. A covenant can set its own.">
              <Input id="watchBufferPct" name="watchBufferPct" type="number" min={1} max={50} step={1} defaultValue={workspace.watchBufferPct ?? ""} placeholder={String(appDefaults.defaultWatchBufferPct)} readOnly={ro} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Certificate signatory" htmlFor="signatoryName" hint="Printed in the signature block.">
                <Input id="signatoryName" name="signatoryName" defaultValue={workspace.signatoryName ?? ""} maxLength={120} placeholder="Name" readOnly={ro} />
              </Field>
              <Field label="Signatory title" htmlFor="signatoryTitle">
                <Input id="signatoryTitle" name="signatoryTitle" defaultValue={workspace.signatoryTitle ?? ""} maxLength={120} placeholder="Chief Financial Officer" readOnly={ro} />
              </Field>
            </div>
          </CardContent>
        </Card>
      </div>
      {!ro && <SaveBar state={state} pending={pending} />}
    </form>
  )
}

/* ----------------------------------------------------------------------------- App layer */

function AppTab({ app }: { app: AppSettings }) {
  const [state, action, pending] = useActionState(updateAppSettingsAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [review, setReview] = useState(app.requireInputReview)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <LayerNote>Covenant Engine settings apply to every client workspace. A workspace&apos;s own values override these defaults.</LayerNote>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Monitoring defaults</CardTitle>
            <CardDescription>Used wherever a workspace or covenant hasn&apos;t set its own.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Default watch buffer (%)" htmlFor="defaultWatchBufferPct" hint="Headroom below this share of the threshold is flagged Watch.">
              <Input id="defaultWatchBufferPct" name="defaultWatchBufferPct" type="number" min={1} max={50} step={1} defaultValue={app.defaultWatchBufferPct} required />
            </Field>
            <div className="flex items-center justify-between gap-4 rounded-md border px-3 py-2.5">
              <div>
                <p className="text-sm font-medium">Reviewed inputs before approval</p>
                <p className="text-xs text-muted-foreground">A certificate can only be approved once every flagged input period behind it has been reviewed.</p>
              </div>
              <Switch checked={review} onCheckedChange={(v) => setReview(Boolean(v))} aria-label="Require reviewed inputs" />
              {review && <input type="hidden" name="requireInputReview" value="on" />}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Certificate disclaimer</CardTitle>
            <CardDescription>Printed on every compliance certificate. Final wording to be confirmed by legal counsel.</CardDescription>
          </CardHeader>
          <CardContent>
            <textarea
              id="certificateDisclaimer"
              name="certificateDisclaimer"
              defaultValue={app.certificateDisclaimer}
              maxLength={2000}
              rows={7}
              required
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </CardContent>
        </Card>
      </div>
      <SaveBar state={state} pending={pending} />
    </form>
  )
}

/* ----------------------------------------------------------------------------- Platform layer */

function PlatformTab({ platform, productTitle }: { platform: PlatformSettings; productTitle: string }) {
  const [state, action, pending] = useActionState(updatePlatformSettingsAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [name, setName] = useState(platform.productName)
  const [approval, setApproval] = useState(platform.requireApproval)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <LayerNote>Platform settings are shared by every Verexon product: CFO Suite, M&amp;A War Room and Covenant Engine.</LayerNote>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Brand</CardTitle>
            <CardDescription>The umbrella name shown on sign-in, in the sidebar and on certificates.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Product family name" htmlFor="productName" hint={`Shown as "${(name || "Verexon").trim()} Covenant Engine". Currently "${productTitle}".`}>
              <Input id="productName" name="productName" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
            </Field>
            <Field label="Support email" htmlFor="supportEmail" hint="Shown to clients on the Help page and the account status page.">
              <Input id="supportEmail" name="supportEmail" type="email" defaultValue={platform.supportEmail} required />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Client access</CardTitle>
            <CardDescription>Applies to sign-ups from every Verexon product.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4 rounded-md border px-3 py-2.5">
              <div>
                <p className="font-medium">New sign-ups need approval</p>
                <p className="text-xs text-muted-foreground">When on, new accounts wait on a holding page until a platform admin approves them.</p>
              </div>
              <Switch checked={approval} onCheckedChange={(v) => setApproval(Boolean(v))} aria-label="Require approval" />
              {approval && <input type="hidden" name="requireApproval" value="on" />}
            </div>
            <Link href="/admin" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ShieldCheckIcon className="size-3.5" /> Open Clients and access
            </Link>
          </CardContent>
        </Card>
      </div>
      <SaveBar state={state} pending={pending} />
    </form>
  )
}

/* ----------------------------------------------------------------------------- Shortcuts and status */

const SHORTCUTS: { keys: string[]; action: string }[] = [
  { keys: ["Ctrl", "K"], action: "Open the command menu to jump to any page or switch theme" },
  { keys: ["Ctrl", "P"], action: "Print the page you are on (certificates print on a clean page)" },
  { keys: ["Ctrl", "B"], action: "Show or hide the sidebar" },
  { keys: ["Esc"], action: "Close a dialog or the command menu" },
]

function ShortcutsTab() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Keyboard shortcuts</CardTitle>
        <CardDescription>On a Mac, use Cmd in place of Ctrl.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {SHORTCUTS.map((s) => (
          <div key={s.action} className="flex items-center justify-between gap-4 py-3 text-sm">
            <span>{s.action}</span>
            <span className="flex shrink-0 gap-1">
              {s.keys.map((k) => (
                <kbd key={k} className="rounded border bg-muted px-2 py-0.5 font-mono text-xs">{k}</kbd>
              ))}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function StatusTab({ status }: { status: WorkspaceStatus[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Workspace status</CardTitle>
        <CardDescription>Live checks on this deployment</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {status.map((s) => (
          <div key={s.label} className="flex gap-3">
            {s.ok ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-positive" /> : <CircleDashedIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
            <div>
              <p className="text-sm font-medium">{s.label}</p>
              <p className="text-xs text-muted-foreground">{s.detail}</p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/* ----------------------------------------------------------------------------- Shell */

export function SettingsClient({
  initialTab,
  productTitle,
  account,
  workspace,
  appDefaults,
  platform,
  isPlatformAdmin,
  status,
  investorAccess = null,
}: {
  investorAccess?: { count: number } | null
  initialTab: string
  productTitle: string
  account: AccountInfo
  workspace: WorkspaceInfo | null
  appDefaults: AppSettings
  platform: PlatformSettings | null
  isPlatformAdmin: boolean
  status: WorkspaceStatus[]
}) {
  const tabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }>; scope: string; show: boolean }[] = [
    { id: "account", label: "Account", icon: UserIcon, scope: "You", show: true },
    { id: "appearance", label: "Appearance", icon: PaletteIcon, scope: "You", show: true },
    { id: "workspace", label: "Workspace", icon: Building2Icon, scope: "This client", show: Boolean(workspace) },
    { id: "app", label: "Covenant Engine", icon: LayersIcon, scope: "All clients", show: isPlatformAdmin },
    { id: "platform", label: "Platform", icon: GlobeIcon, scope: "All products", show: isPlatformAdmin && Boolean(platform) },
    { id: "shortcuts", label: "Shortcuts", icon: KeyboardIcon, scope: "Reference", show: true },
    { id: "status", label: "Status", icon: CheckCircle2Icon, scope: "Diagnostics", show: true },
  ]
  const visible = tabs.filter((t) => t.show)
  const [tab, setTab] = useState<TabId>((visible.find((t) => t.id === initialTab)?.id ?? "account") as TabId)

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title="Settings" description={isPlatformAdmin ? `Every control for ${productTitle}, from your own account to the settings shared by all clients.` : workspace ? "Your account and the settings for this workspace." : "Your account settings."} />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:flex-col">
          {visible.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors",
                tab === t.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              <t.icon className="size-4" />
              <span className="flex-1">{t.label}</span>
              <span className="hidden text-[10px] uppercase tracking-wide text-muted-foreground/70 lg:inline">{t.scope}</span>
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {tab === "account" && <AccountTab account={account} />}
          {tab === "appearance" && <AppearanceTab />}
          {tab === "workspace" && workspace && <WorkspaceTab workspace={workspace} appDefaults={appDefaults} />}
          {tab === "workspace" && workspace && investorAccess && (
            <Card className="mt-4" data-investor-access-card>
              <CardHeader>
                <CardTitle className="text-sm">Investor access</CardTitle>
                <CardDescription>
                  {investorAccess.count === 0
                    ? "Not shared with any investor. A private equity investor using PE Command Center can ask to see approved compliance certificates; you accept or refuse with their one-time code."
                    : `Approved compliance certificates are shared, read-only, with ${investorAccess.count} investor${investorAccess.count === 1 ? "" : "s"}.`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/investor-access" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                  Manage investor access
                </Link>
              </CardContent>
            </Card>
          )}
          {tab === "app" && isPlatformAdmin && <AppTab app={appDefaults} />}
          {tab === "platform" && platform && <PlatformTab platform={platform} productTitle={productTitle} />}
          {tab === "shortcuts" && <ShortcutsTab />}
          {tab === "status" && <StatusTab status={status} />}
        </div>
      </div>
    </div>
  )
}
