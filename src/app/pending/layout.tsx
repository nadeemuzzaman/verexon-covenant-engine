import type { Metadata } from "next"
import { brandTitle, getBranding } from "@/lib/branding"

export async function generateMetadata(): Promise<Metadata> {
  const name = brandTitle(await getBranding())
  return { title: { template: `%s · ${name}`, default: name } }
}

export default function PendingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
