/**
 * Firm team roles (platform_0012, audit PE-12). One rule book for War Room and
 * PE Command Center, so a role means the same thing in both products.
 * Pure: the product looks the role up on the server (platform.firm_role_for)
 * and asks firmCan before every read, write, sign-off or team change.
 */

export type FirmRole = "owner" | "admin" | "approver" | "editor" | "viewer"
export type FirmAction = "read" | "edit" | "approve" | "manage_team" | "manage_settings"

const ROLES: readonly FirmRole[] = ["owner", "admin", "approver", "editor", "viewer"]

const GRANTS: Record<FirmRole, readonly FirmAction[]> = {
  owner: ["read", "edit", "approve", "manage_team", "manage_settings"],
  admin: ["read", "edit", "approve", "manage_team", "manage_settings"],
  approver: ["read", "edit", "approve"],
  editor: ["read", "edit"],
  viewer: ["read"],
}

/** A role read from the database, or null for anything unknown (treated as no access). */
export function asFirmRole(value: unknown): FirmRole | null {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value) ? (value as FirmRole) : null
}

/** Whether a role may take an action. Unknown or missing roles may do nothing. */
export function firmCan(role: unknown, action: FirmAction): boolean {
  const r = asFirmRole(role)
  return r !== null && GRANTS[r].includes(action)
}

/**
 * Maker-checker: an approval counts only from an approver (or owner/admin) who is
 * not the person who made the change being approved. Fails closed: with no recorded
 * maker nobody may approve (audit PLAT-12). The database enforces the same rule
 * (platform_0014, platform.enforce_maker_checker); this check only decides what the
 * screen offers.
 */
export function canApproveChange(role: unknown, approverId: string | null | undefined, makerId: string | null | undefined): boolean {
  return firmCan(role, "approve") && !!approverId && !!makerId && approverId !== makerId
}

/** Why an approval is refused, in plain words, or null when it may go ahead. */
export function approvalRefusal(role: unknown, approverId: string | null | undefined, makerId: string | null | undefined): string | null {
  if (!approverId) return "Sign in again to approve."
  if (!firmCan(role, "approve")) return "Your role can't approve. Ask an approver, an admin or the owner."
  if (!makerId) return "This record has no preparer on file, so it can't be approved. Save it again first."
  if (approverId === makerId) return "You prepared this, so someone else has to approve it."
  return null
}

/** Plain label for screens and the team list. */
export function firmRoleLabel(role: unknown): string {
  switch (asFirmRole(role)) {
    case "owner": return "Owner"
    case "admin": return "Admin"
    case "approver": return "Approver"
    case "editor": return "Editor"
    case "viewer": return "Viewer"
    default: return "No access"
  }
}

/** Roles an inviter may hand out: only the owner can make admins. */
export function invitableRoles(inviter: unknown): FirmRole[] {
  const r = asFirmRole(inviter)
  if (r === "owner") return ["admin", "approver", "editor", "viewer"]
  if (r === "admin") return ["approver", "editor", "viewer"]
  return []
}
