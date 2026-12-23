// Share link tokens (P25): 32 random bytes, base64url. Only the SHA-256 hash
// is stored; the token itself exists only in the link given to the user.
import { createHash, randomBytes } from "node:crypto"

export const newShareToken = () => randomBytes(32).toString("base64url")

export const hashShareToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex")

/** A well-formed token: exactly 43 base64url characters. */
export const isShareToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token)

export const SHARE_DAYS = [7, 30, 90] as const
