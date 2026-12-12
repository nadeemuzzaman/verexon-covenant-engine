import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { Button } from "@/components/ui/button"
import { signOutAction } from "@/app/(auth)/actions"

export const metadata: Metadata = { title: "Workspace unavailable" }

export default function SetupNeededPage() {
  return (
    <AuthShell
      title="Your workspace isn't available"
      subtitle="You're signed in, but the workspace couldn't be loaded. This usually means the database is being updated. Try again in a few minutes."
    >
      <form action={signOutAction}>
        <Button type="submit" variant="outline" className="w-full">Sign out</Button>
      </form>
    </AuthShell>
  )
}
