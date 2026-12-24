"use server"

import { track } from "@/lib/observability/track"

import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { isEmailAllowed } from "@/lib/auth/config"
import { safeRedirectPath } from "@/lib/auth/safe-next"
import { isPwnedPassword, PWNED_MESSAGE } from "@/lib/auth/pwned"
import { clientIp, minutes, rateBlocked, rateHit } from "@/lib/rate-limit"
import { refusedBySignupGuard, signupProof, SIGNUP_GUARD_MESSAGE } from "@/lib/auth/signup-ticket"
import { TURNSTILE_MESSAGE, verifyTurnstile } from "@/lib/auth/turnstile"

export type AuthFormState =
  | { error?: string; success?: string; unconfirmedEmail?: string; values?: Record<string, string> }
  | undefined

const NOT_CONFIGURED = "Sign-in isn't configured on this deployment yet. Contact your Verexon advisor."

function safeNext(next: FormDataEntryValue | null): string {
  // Only same-site paths: no "//", "/\\", schemes, control characters or encoded variants (PLAT-04).
  if (next === null || next === "") return "/dashboard"
  return safeRedirectPath(next)
}

async function siteOrigin(): Promise<string> {
  const h = await headers()
  const proto = h.get("x-forwarded-proto") ?? "https"
  const host = h.get("x-forwarded-host") ?? h.get("host")
  return `${proto}://${host}`
}

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  const password = String(formData.get("password") ?? "")
  if (!email || !password) return { error: "Enter your email and password." }

  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: NOT_CONFIGURED }

  // Every attempt counts against the visitor's address; only failures count
  // against the account, so a locked account also stops a slow guesser.
  const ip = await clientIp()
  if (!(await rateHit(supabase, "sign_in_ip", ip)) || (await rateBlocked(supabase, "sign_in_account", email))) {
    return { error: `Too many sign-in attempts. Wait ${minutes("sign_in_account")} minutes, or use "Email me a sign-in link instead".`, values: { email } }
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error && error.code !== "email_not_confirmed") await rateHit(supabase, "sign_in_account", email)
  if (error?.code === "email_not_confirmed") {
    return { error: "Confirm your email first. Use the link we sent when you signed up.", unconfirmedEmail: email, values: { email } }
  }
  if (error || !data.user) return { error: "That email and password don't match an account.", values: { email } }
  if (!isEmailAllowed(data.user.email)) {
    await supabase.auth.signOut()
    return { error: "This account doesn't have access to this workspace." }
  }
  track("signed_in", data.user.id)
  redirect(safeNext(formData.get("next")))
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function field(formData: FormData, name: string, max = 120): string {
  return String(formData.get(name) ?? "").trim().replace(/\s+/g, " ").slice(0, max)
}

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  // Hidden field that people never see; bots that fill every input get a
  // normal-looking answer and no account.
  if (String(formData.get("website") ?? "") !== "") {
    return { success: "Check your inbox to confirm your email." }
  }
  const fullName = field(formData, "fullName")
  const company = field(formData, "company")
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  const password = String(formData.get("password") ?? "")
  const confirm = String(formData.get("confirm") ?? "")
  const values = { fullName, company, email }

  if (!fullName) return { error: "Enter your full name.", values }
  if (!company) return { error: "Enter your company name.", values }
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid work email.", values }
  if (password.length < 12) return { error: "Use a password of at least 12 characters.", values }
  if (password.length > 72) return { error: "Use a password of 72 characters or fewer.", values }
  if (password !== confirm) return { error: "The two passwords don't match.", values }
  if (await isPwnedPassword(password)) return { error: PWNED_MESSAGE, values }
  if (!isEmailAllowed(email)) return { error: "Sign-up isn't open to this email address.", values }

  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: NOT_CONFIGURED }
  if (!(await rateHit(supabase, "sign_up_ip", await clientIp()))) {
    return { error: "Too many sign-ups from this connection. Try again in an hour.", values }
  }
  const origin = await siteOrigin()
  if (!(await verifyTurnstile(formData.get("cf-turnstile-response"), await clientIp()))) return { error: TURNSTILE_MESSAGE, values }
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, company, app: "covenant_engine", ...signupProof(email, "covenant_engine") },
      emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
    },
  })
  if (error) {
    if (refusedBySignupGuard(error)) return { error: SIGNUP_GUARD_MESSAGE, values }
    if (error.code === "signup_disabled") return { error: "New sign-ups are closed right now. Contact Verexon for access.", values }
    if (error.code === "weak_password") return { error: "Choose a stronger password: mix words, numbers and symbols.", values }
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return { error: "Too many sign-ups in a short time. Try again in a few minutes.", values }
    }
    console.error("[covenant-engine][auth] sign-up failed:", error.code, error.message)
    return { error: "We couldn't create your account just now. Try again shortly.", values }
  }
  // Same answer whether or not the email already had an account.
  return { success: email }
}

export async function resendConfirmationAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email." }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: NOT_CONFIGURED }
  if (!(await rateHit(supabase, "email_ip", await clientIp())) || !(await rateHit(supabase, "email_account", email))) {
    return { error: "Too many emails asked for. Try again in an hour." }
  }
  const origin = await siteOrigin()
  const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${origin}/auth/callback?next=/dashboard` } })
  if (error && (error.code === "over_email_send_rate_limit" || error.status === 429)) {
    return { error: "Please wait a minute before asking for another email." }
  }
  return { success: "If that account is waiting for confirmation, a new link is on its way." }
}

export async function forgotPasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  if (!email) return { error: "Enter the email address on your account." }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: NOT_CONFIGURED }
  if (!(await rateHit(supabase, "email_ip", await clientIp())) || !(await rateHit(supabase, "email_account", email))) {
    return { error: "Too many reset emails asked for. Try again in an hour." }
  }
  const origin = await siteOrigin()
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=/update-password` })
  // Same answer whether or not the account exists, so the form can't be used to probe for users.
  return { success: "If that email has an account, a reset link is on its way. It expires in one hour." }
}

export async function updatePasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const password = String(formData.get("password") ?? "")
  const confirm = String(formData.get("confirm") ?? "")
  if (password.length < 12) return { error: "Use at least 12 characters." }
  if (password !== confirm) return { error: "The two passwords don't match." }
  if (await isPwnedPassword(password)) return { error: PWNED_MESSAGE }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: NOT_CONFIGURED }
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) return { error: "Your reset link has expired. Request a new one." }
  const { error } = await supabase.auth.updateUser({ password })
  if (error) return { error: error.message }
  return { success: "Password updated." }
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient()
  if (supabase) await supabase.auth.signOut()
  redirect("/sign-in")
}

/**
 * Sign-in by emailed link, for existing accounts only (no account is created
 * here). The answer is the same whether or not the address has an account,
 * so the form can't be used to find out who has one.
 */
export async function signInLinkAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase()
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid work email.", values: { email } }
  if (!isEmailAllowed(email)) return { error: "This account doesn't have access to this workspace.", values: { email } }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: NOT_CONFIGURED }
  if (!(await rateHit(supabase, "email_ip", await clientIp())) || !(await rateHit(supabase, "email_account", email))) {
    return { error: "Too many sign-in links asked for. Try again in an hour.", values: { email } }
  }
  const origin = await siteOrigin()
  const next = safeNext(formData.get("next"))
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  })
  if (error && (error.code === "over_email_send_rate_limit" || error.status === 429)) {
    return { error: "Please wait a minute before asking for another link.", values: { email } }
  }
  if (error && error.code !== "otp_disabled" && error.code !== "user_not_found") {
    console.error("[covenant-engine][auth] sign-in link failed:", error.code, error.message)
  }
  return { success: "If that email has a workspace, a sign-in link is on its way. Open it in this browser." }
}
