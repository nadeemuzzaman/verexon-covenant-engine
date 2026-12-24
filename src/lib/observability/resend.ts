import "server-only"

// Emails the app sends itself (invites, reminders). Sign-in mail stays on Supabase SMTP.
// Off without RESEND_API_KEY. In this round only the test mailbox can receive anything.
export const EMAIL_SENDER = { address: "no-reply@verexonconsultancy.com", name: "Verexon Consultancy" }
export const TEST_RECIPIENTS: readonly string[] = ["nadeem.zaman.cfo@gmail.com"]

export type SendResult = { sent: boolean; reason?: "off" | "recipient_not_allowed" | "failed" }

export async function sendProductEmail(msg: { to: string; subject: string; text: string }, env: NodeJS.ProcessEnv = process.env): Promise<SendResult> {
  const key = env.RESEND_API_KEY
  if (!key) return { sent: false, reason: "off" }
  const to = msg.to.trim().toLowerCase()
  if (!TEST_RECIPIENTS.includes(to)) return { sent: false, reason: "recipient_not_allowed" }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: `${EMAIL_SENDER.name} <${EMAIL_SENDER.address}>`, to: [to], subject: msg.subject.slice(0, 200), text: msg.text.slice(0, 20000) }),
      signal: AbortSignal.timeout(5000),
    })
    return res.ok ? { sent: true } : { sent: false, reason: "failed" }
  } catch {
    return { sent: false, reason: "failed" }
  }
}
