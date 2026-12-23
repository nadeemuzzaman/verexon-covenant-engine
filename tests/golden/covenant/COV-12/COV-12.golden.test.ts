// COV-12 golden: certificate wording must reflect waived and cured results, state the amount
// outstanding as at the test date, and confirm that no Default is continuing.
// FAILS on main 99cd76d; PASSES once the certificate template is corrected.
import { describe, expect, it } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { CertificateDocument } from "@/components/covenants/certificate-document"
import input from "./input.json"
import expected from "./expected.json"

function render(): string {
  const cert = {
    id: "e0000000-0000-0000-0000-000000000001", status: "approved" as const, kind: "compliance" as const,
    snapshot: input.snapshot as never, preparedAt: "2026-08-14T09:00:00Z", note: null, inputsHash: "a".repeat(64),
    reviewedBy: "r", preparedBy: "p", approvedBy: "o",
  }
  const html = renderToStaticMarkup(createElement(CertificateDocument, { cert, product: "Covenant Engine", signoffs: [] }))
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/\s+/g, " ")
}

// The confirmation statement: from "We confirm" to the results table heading.
function confirmation(text: string): string {
  const i = text.search(/We confirm/i)
  const j = text.indexOf("Covenant results")
  return i >= 0 && j > i ? text.slice(i, j) : text
}

describe("COV-12 certificate wording", () => {
  const text = confirmation(render())
  for (const s of expected.mustNotContain) it(`does not say "${s}" when a covenant was waived`, () => expect(text).not.toContain(s))
  for (const m of expected.mustMatch) it(`states: ${m.why}`, () => expect(text).toMatch(new RegExp(m.re, "i")))
  for (const m of expected.mustNotMatch) it(`does not state: ${m.why}`, () => expect(text).not.toMatch(new RegExp(m.re, "i")))
})
