import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { UpdatePasswordForm } from "@/components/auth/update-password-form"
import { requireUser } from "@/lib/supabase/auth"

export const metadata: Metadata = { title: "Choose a new password" }

export default async function UpdatePasswordPage() {
  const user = await requireUser()
  return (
    <AuthShell title="Choose a new password" subtitle={`For ${user.email}. Use at least 12 characters.`}>
      <UpdatePasswordForm />
    </AuthShell>
  )
}
