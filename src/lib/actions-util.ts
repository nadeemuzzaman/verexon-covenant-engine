// Small helpers shared by server actions: field parsing and the signed-in
// workspace's database session.

import { createSupabaseServerClient, type CovDb } from "@/lib/supabase/auth"
import { parseAmount } from "@/lib/covenants/parse"
import { getActiveContext, type WorkspaceContext } from "@/lib/workspace"

export type ActionResult = { ok: boolean; message: string; details?: string[] }

export async function session(): Promise<{ ctx: WorkspaceContext; db: CovDb } | null> {
  const ctx = await getActiveContext()
  if (!ctx) return null
  const db = await createSupabaseServerClient()
  if (!db) return null
  return { ctx, db }
}

export const NO_SESSION: ActionResult = { ok: false, message: "Your session has ended or the workspace isn't available. Sign in again." }

export function text(fd: FormData, name: string, max = 160): string | null {
  const v = String(fd.get(name) ?? "").trim().replace(/\s+/g, " ")
  return v ? v.slice(0, max) : null
}

export function longText(fd: FormData, name: string, max = 2000): string | null {
  const v = String(fd.get(name) ?? "").trim()
  return v ? v.slice(0, max) : null
}

/** A number typed by a person: "1,250,000", "(500)", "3.5". Blank is null; anything else unreadable is an error. */
export function amount(fd: FormData, name: string): { value: number | null; error: string | null } {
  const raw = String(fd.get(name) ?? "").trim()
  if (!raw) return { value: null, error: null }
  // The same reader as uploads, so a typed figure and an uploaded one are read alike
  // (brackets, trailing minus, the Unicode minus, "USD", and clear reasons for
  // other currencies or dots between thousands).
  const r = parseAmount(raw)
  if (r.error) return { value: null, error: r.error.replace(/ is not an amount$/, " is not a number") }
  return { value: r.value, error: null }
}

export function date(fd: FormData, name: string): string | null {
  const v = String(fd.get(name) ?? "").trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = new Date(`${v}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? null : v
}

export function dbMessage(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "Something went wrong."
  if (e.code === "23505") return "That already exists. Edit the existing entry instead."
  // 23503 from a foreign key is a stale reference; the database's own record guards
  // (approved certificates, sent certificates) raise 23503 with a message to show.
  if (e.code === "23503") return e.message && !/foreign key|violates/i.test(e.message) ? e.message : "That refers to something that no longer exists. Refresh the page."
  if (e.code === "23514") return "One of the values is outside what's allowed. Check the form."
  if (e.code === "42501") return e.message && !e.message.includes("row-level") ? e.message : "You don't have permission to do that."
  return e.message ?? "Something went wrong."
}
