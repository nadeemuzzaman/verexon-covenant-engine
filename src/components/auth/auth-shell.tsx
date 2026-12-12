import { CalendarClockIcon, FileCheck2Icon, ShieldCheckIcon } from "lucide-react"
import { brandTitle, getBranding } from "@/lib/branding"
import { BrandMark } from "@/components/brand-mark"

export { FormMessage } from "@/components/auth/form-message"

const PILLARS = [
  { icon: CalendarClockIcon, title: "Every test, ahead of time", body: "Leverage, cover, liquidity and net worth tested on each date, with headroom and early warning from your projections." },
  { icon: FileCheck2Icon, title: "Certificates you can sign", body: "Compliance certificates built from checked figures, reviewed and approved in the workspace, with a full audit trail." },
  { icon: ShieldCheckIcon, title: "Private by design", body: "Each company works in its own workspace. No other client can see your figures." },
]

/** Server component: the two-panel frame for sign-in, sign-up and account pages. */
export async function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const name = brandTitle(await getBranding())
  return (
    <div className="flex min-h-svh">
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-[#0a0d12] p-12 text-[#e9edf3] lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #e9edf3 1px, transparent 1px), linear-gradient(to bottom, #e9edf3 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-[460px] rounded-full bg-[#4c8dff]/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-40 size-[520px] rounded-full bg-[#c8a55a]/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <BrandMark className="size-9" />
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">{name}</p>
            <p className="text-xs text-[#8a94a6]">by Verexon Consultancy</p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-9">
          <h2 className="font-heading text-4xl font-semibold leading-[1.15] tracking-tight">
            Know where every covenant stands before your lender asks.
          </h2>
          <ul className="space-y-6">
            {PILLARS.map(({ icon: Icon, title: t, body }) => (
              <li key={t} className="flex gap-3.5">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04]">
                  <Icon className="size-4 text-[#c8a55a]" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t}</p>
                  <p className="text-sm leading-relaxed text-[#8a94a6]">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-[#5f6878]">
          © {new Date().getFullYear()} Verexon Global Consulting (Pvt) Ltd. Confidential client workspace.
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-background px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <BrandMark className="size-9" />
            <p className="text-sm font-semibold">{name}</p>
          </div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  )
}
