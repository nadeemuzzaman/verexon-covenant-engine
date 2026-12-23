import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { AppSidebar } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { DynamicBreadcrumb } from "@/components/dynamic-breadcrumb"
import { FormatProvider } from "@/components/providers/format-provider"
import { DisplayCurrencyNote } from "@/components/display-currency-note"
import { getDisplayCurrency } from "@/lib/display-currency"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { requireUser } from "@/lib/supabase/auth"
import { getWorkspaceContext, productTitle } from "@/lib/workspace"
import { brandTitle, getBranding } from "@/lib/branding"
import { normalizePrefs } from "@/lib/format-prefs"

export async function generateMetadata(): Promise<Metadata> {
  const name = brandTitle(await getBranding())
  return { title: { template: `%s · ${name}`, default: name } }
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Server-side gate for every page, independent of the proxy.
  const user = await requireUser()
  const ctx = await getWorkspaceContext()
  if (!ctx) redirect("/setup-needed")
  // Accounts awaiting approval or paused by an admin see a status page only.
  // So do companies whose plan doesn't include Covenant Engine (each product is sold on its own).
  if (ctx.profile.status !== "active" || !ctx.entitled) redirect("/pending")

  const displayName = ctx.profile.fullName || user.email?.split("@")[0] || "You"
  const title = productTitle(ctx)
  const display = await getDisplayCurrency()

  return (
    <SidebarProvider>
      <AppSidebar
        data-print-hide
        userEmail={user.email ?? ""}
        userName={displayName}
        productName={title}
        companyName={ctx.clientName}
        perspective={ctx.perspective}
        isAdmin={ctx.profile.isPlatformAdmin}
        suite={ctx.suite}
      />
      <SidebarInset className="min-w-0">
        <header className="flex h-16 shrink-0 items-center gap-2" data-print-hide>
          <div className="flex items-center gap-2 px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 data-vertical:h-4 data-vertical:self-auto" />
            <DynamicBreadcrumb />
          </div>
          <div className="ml-auto flex items-center gap-3 pr-4">
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium">{displayName}</p>
              <p className="text-xs text-muted-foreground">{ctx.clientName}</p>
            </div>
          </div>
        </header>
        <CommandPalette perspective={ctx.perspective} />
        <FormatProvider prefs={normalizePrefs({ units: ctx.displayUnits, ...display })}>
          <DisplayCurrencyNote display={display} />
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        </FormatProvider>
      </SidebarInset>
    </SidebarProvider>
  )
}
