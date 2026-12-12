import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { SignUpForm } from "@/components/auth/sign-up-form"

export const metadata: Metadata = { title: "Create your workspace" }

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Set up a private finance workspace for your company. It takes a minute, and no other company can see your figures."
    >
      <SignUpForm />
    </AuthShell>
  )
}
