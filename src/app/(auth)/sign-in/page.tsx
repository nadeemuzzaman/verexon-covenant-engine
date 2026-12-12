import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { SignInForm } from "@/components/auth/sign-in-form"

export const metadata: Metadata = { title: "Sign in" }

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; error?: string; confirmed?: string }> }) {
  const { next, reset, error, confirmed } = await searchParams
  return (
    <AuthShell title="Sign in" subtitle="Welcome back. Sign in to your company's finance workspace.">
      <SignInForm next={next ?? "/dashboard"} passwordReset={reset === "1"} linkExpired={error === "link"} emailConfirmed={confirmed === "1"} />
    </AuthShell>
  )
}
