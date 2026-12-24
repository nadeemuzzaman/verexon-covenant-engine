import "server-only"
import { createHmac } from "node:crypto"

export const PRODUCT = "covenant-engine"
export const release = () => (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 12)

/** Contract rule 3: a user or workspace leaves only as an HMAC; with no secret set, no id at all. */
export function pseudonym(kind: "user" | "workspace", id: string | null | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env.OBSERVABILITY_HMAC_SECRET
  if (!secret || !id) return null
  return createHmac("sha256", secret).update(`verexon:${kind}:${id}`).digest("hex").slice(0, 32)
}
