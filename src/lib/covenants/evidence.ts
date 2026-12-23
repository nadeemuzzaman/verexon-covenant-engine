/**
 * Evidence grades for Covenant Engine figures (P12), on the shared Verexon
 * scale in src/lib/trust/evidence.ts (same as CFO Suite and War Room).
 *
 * An input period is documented when it was read from a file or from CFO
 * Suite's ledger, stated when a person typed it (management figures,
 * including a management projection), and inference when the platform
 * produced it (a forward-headroom forecast). A covenant figure takes the
 * weakest grade of the periods it rests on; a figure the engine derives
 * (net debt, a ratio) is an inference from those.
 */

// Server only (anti-cloning, audit CFO-06).
import "server-only"
import { weakest, type EvidenceGrade } from "@/lib/trust/evidence"
import type { FinancialPeriod } from "./types"

export function periodGrade(p: Pick<FinancialPeriod, "source">): EvidenceGrade {
  if (p.source === "upload" || p.source === "cfo_suite") return "documented"
  if (p.source === "forecast") return "inference"
  return "stated"
}

export function figureGrade(periods: Pick<FinancialPeriod, "source">[], derived: boolean): EvidenceGrade | null {
  if (!periods.length) return derived ? "inference" : null
  const base = weakest(...periods.map(periodGrade))
  return derived ? weakest(base, "inference") : base
}
