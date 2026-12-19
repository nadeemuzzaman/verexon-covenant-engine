import { brandTitle, getBranding } from "@/lib/branding"
import { BrandMark } from "@/components/brand-mark"

export { FormMessage } from "@/components/auth/form-message"

const PILLARS = [
  { title: "Every test, ahead of time", body: "Leverage, cover, liquidity and net worth tested on each date, with headroom and early warning from your projections." },
  { title: "Certificates you can sign", body: "Compliance certificates built from checked figures, reviewed and approved in the workspace, with a full audit trail." },
  { title: "Private by design", body: "Each company works in its own workspace. No other client can see your figures." },
]

/**
 * Server component: the split frame for sign-in, sign-up and account pages
 * (design spec section 6). The left panel is always the dark theme; the form
 * sits on the surface colour of the chosen theme.
 */
export async function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const name = brandTitle(await getBranding())
  return (
    <div className="flex min-h-svh">
      <div className="dark hidden w-[46%] flex-col justify-between bg-[var(--page)] p-12 text-[var(--text-body)] lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element -- static wordmark */}
        <img src="/brand/verexon-wordmark-on-dark.png" alt="Verexon Consultancy" className="h-14 w-auto self-start" />

        <div className="max-w-md space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[2px] text-[var(--gold-text)]">Confidential client workspace</p>
            <p className="font-heading text-sm font-medium text-[var(--text-muted)]">{name}</p>
            <h2 className="font-heading text-[28px] font-medium leading-[1.3] text-[var(--text-primary)]">
              Know where every covenant stands before your lender asks.
            </h2>
          </div>
          <ul className="space-y-5 border-l border-[var(--line)] pl-5">
            {PILLARS.map(({ title: t, body }) => (
              <li key={t}>
                <p className="text-sm font-medium text-[var(--text-primary)]">{t}</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">{body}</p>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-[var(--text-muted)]">© 2027 Verexon Consultancy</p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-card px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <BrandMark className="size-10" />
            <p className="font-heading text-sm font-medium">{name}</p>
          </div>
          <h1 className="font-heading text-[28px] font-medium leading-[1.3]">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  )
}
