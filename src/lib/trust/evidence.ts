// Evidence grading, shared by every Verexon product (P12).
//
// Every fact the platform shows or an AI sentence rests on carries one of
// three grades, so a reader knows how far to rely on it:
//   documented  read from a source record: an uploaded trial balance,
//               statement, bank statement or ledger export
//   stated      entered or asserted by a person: a target, a budget, a note
//   inference   worked out by the platform from documented or stated facts:
//               a ratio, a trend, a pattern, a match
// A finding is an observation for a person to confirm, never a conclusion.

export type EvidenceGrade = "documented" | "stated" | "inference"

export const EVIDENCE: Record<EvidenceGrade, { label: string; short: string; meaning: string }> = {
  documented: { label: "Documented", short: "D", meaning: "Read from a source record, such as an uploaded trial balance, statement or bank file." },
  stated: { label: "Stated", short: "S", meaning: "Entered or asserted by a person, such as a target, budget or note. Not checked against a record." },
  inference: { label: "Inference", short: "I", meaning: "Worked out by the platform from documented or stated facts. Confirm before relying on it." },
}

/** The weakest grade wins when a fact rests on several. */
export function weakest(...grades: EvidenceGrade[]): EvidenceGrade {
  if (grades.includes("inference")) return "inference"
  if (grades.includes("stated")) return "stated"
  return "documented"
}
