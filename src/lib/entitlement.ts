// Whether the active company's plan includes Covenant Engine, and which status
// page a user who can't get in sees (audit PLAT-05). A failed platform lookup is
// "unknown", never "not part of your plan"; PLATFORM_ENTITLEMENT_MODE decides
// whether unknown lets the user in ("open", the default) or waits ("closed").

import { planAnswer, type EntitlementMode, type PlanAnswer } from "@/platform-kit/plan"
import { workspaceHasApp } from "@/lib/suite"

/** true / false from the platform's my_workspaces answer; null when it could not be read. */
export function entitlementLookup(workspaces: unknown, workspaceId: string, appKey: string): boolean | null {
  if (!Array.isArray(workspaces)) return null
  return workspaceHasApp(workspaces, workspaceId, appKey)
}

export interface Entitlement {
  /** May use the product (entitled, or unknown in open mode). */
  entitled: boolean
  /** The plan could not be read and closed mode keeps the user out. */
  planUnknown: boolean
  answer: PlanAnswer
}

export function decideEntitlement(lookup: boolean | null, mode?: EntitlementMode): Entitlement {
  const answer = planAnswer(lookup, mode)
  if (answer.kind === "entitled") return { entitled: true, planUnknown: false, answer }
  if (answer.kind === "not_entitled") return { entitled: false, planUnknown: false, answer }
  return { entitled: answer.letIn, planUnknown: !answer.letIn, answer }
}

export type StatusPage = "suspended" | "plan_unknown" | "not_in_plan" | "pending"

/** Which status page /pending shows (null: nothing stops the user, go to the product). */
export function statusPage(ctx: { status: "pending" | "active" | "suspended"; entitled: boolean; planUnknown: boolean }): StatusPage | null {
  if (ctx.status === "suspended") return "suspended"
  if (ctx.status !== "active") return "pending"
  if (ctx.entitled) return null
  return ctx.planUnknown ? "plan_unknown" : "not_in_plan"
}
