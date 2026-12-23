// Golden library of synthetic borrower packs, each shaped like the files that
// arrive from a borrower's accountant. Every figure is made up. The tests in
// golden.test.ts run each pack through import, data checks, covenant tests and
// the certificate gate, and pin what the reader is shown.
//
// Base quarter (full figures): revenue 1,000; EBITDA 250; interest 50;
// principal 100; taxes 20; capex 30; cash 400; debt 3,000; current assets 900;
// current liabilities 600; equity 2,000. At 31 Dec 2026 that gives net leverage
// 2.6x, interest cover 5.0x, DSCR 1.33x and a current ratio of 1.5x.

export type GoldenPack = { name: string; csv: string }

const HEAD = "Period end,2026-03-31,2026-06-30,2026-09-30,2026-12-31\nMonths in period,3,3,3,3\n"
const row = (label: string, ...cells: (string | number)[]) => `${label},${cells.map((c) => (typeof c === "string" && c.includes(",") ? `"${c}"` : c)).join(",")}\n`
const four = (label: string, v: string | number) => row(label, v, v, v, v)

const BODY = (over: Record<string, (string | number)[]> = {}) =>
  [
    ["Revenue", 1000],
    ["EBITDA", 250],
    ["Interest expense", 50],
    ["Scheduled principal", 100],
    ["Taxes paid", 20],
    ["Capex", 30],
    ["Cash", 400],
    ["Total debt", 3000],
    ["Current assets", 900],
    ["Current liabilities", 600],
    ["Total equity", 2000],
  ]
    .map(([label, v]) => (over[label as string] ? row(label as string, ...over[label as string]) : four(label as string, v)))
    .join("")

export const PACKS = {
  /** Control: a tidy pack. Nothing to flag, everything compliant. */
  clean: { name: "Clean quarterly pack", csv: HEAD + BODY() },

  /** The accountant sent year-to-date figures under quarter headings. */
  yearToDate: {
    name: "Year-to-date figures under quarter headings",
    csv: HEAD + BODY({ Revenue: [1000, 2000, 3000, 4000], EBITDA: [150, 300, 450, 600] }),
  },

  /** Outflows typed as negatives, in brackets, as a ledger export shows them. */
  signFlip: {
    name: "Interest and capex entered as negatives",
    csv: HEAD + BODY({ "Interest expense": ["(50)", "(50)", "(50)", "(50)"], Capex: ["(30)", "(30)", "(30)", "(30)"] }),
  },

  /** Second quarter left out of the file. */
  missingPeriod: {
    name: "Second quarter missing",
    csv:
      "Period end,2026-03-31,2026-09-30,2026-12-31\nMonths in period,3,3,3\n" +
      BODY().replace(/^([^,\n]+),([^,\n]+|"[^"]*"),([^,\n]+|"[^"]*"),([^,\n]+|"[^"]*"),([^,\n]+|"[^"]*")$/gm, "$1,$2,$4,$5"),
  },

  /** Figures in dirhams, said in the units row: converted at the fixed peg. */
  otherCurrencyUnits: {
    name: "Units row in AED thousands",
    csv: "Units,AED thousands\n" + HEAD + BODY(),
  },

  /** Pakistani rupee books with no rate: there is no peg, so a rate is needed. */
  floatingNoRate: {
    name: "PKR figures without an exchange rate",
    csv: "Currency,PKR\n" + HEAD + BODY(),
  },

  /** Pakistani rupee books with average and closing rates per quarter. */
  floatingWithRates: {
    name: "PKR figures with average and closing rates",
    csv: "Currency,PKR\n" + HEAD + "Average rate,280,280,280,280\nClosing rate,280,280,280,250\n" + BODY(),
  },

  /** Rate typed the wrong way round (USD per dirham). */
  invertedRate: {
    name: "AED rate typed upside down",
    csv: "Currency,AED\n" + HEAD + "Rate per USD,0.2723,0.2723,0.2723,0.2723\n" + BODY(),
  },

  /** One column pasted from a dirham ledger. */
  otherCurrencyCell: {
    name: "One quarter's cash in AED",
    csv: HEAD + BODY({ Cash: [400, 400, 400, "AED 1,470"] }),
  },

  /** Q3 sent twice: the original and a restated column. */
  restated: {
    name: "Third quarter restated",
    csv:
      "Period end,2026-03-31,2026-06-30,2026-09-30,2026-09-30 (restated),2026-12-31\nMonths in period,3,3,3,3,3\n" +
      [
        ["Revenue", 1000, 1000, 1000, 1000, 1000],
        ["EBITDA", 250, 250, 400, 180, 250],
        ["Interest expense", 50, 50, 50, 50, 50],
        ["Scheduled principal", 100, 100, 100, 100, 100],
        ["Taxes paid", 20, 20, 20, 20, 20],
        ["Capex", 30, 30, 30, 30, 30],
        ["Cash", 400, 400, 400, 400, 400],
        ["Total debt", 3000, 3000, 3000, 3000, 3000],
        ["Current assets", 900, 900, 900, 900, 900],
        ["Current liabilities", 600, 600, 600, 600, 600],
        ["Total equity", 2000, 2000, 2000, 2000, 2000],
      ]
        .map(([l, ...v]) => row(l as string, ...(v as number[])))
        .join(""),
  },

  /** A real-looking accountant's sheet: notes, footnotes, word labels, thousands. */
  sloppy: {
    name: "Accountant's working sheet with notes",
    csv: [
      "Borrower pack - DRAFT - for discussion only,,,,",
      'Amounts in,USD (000),,,',
      "Period end,31-Mar-2026,30 Jun 2026,Sep-26,31 Dec 2026 (audited)",
      "Months in period,quarter,Qtr,3,Q",
      'Revenue,"1,000","1,000*","1,000",1000',
      "EBITDA (see note 3),250,250,250,250",
      "Finance costs,50,50,50,50 ",
      "Scheduled principal,100,100,100,100",
      "Taxes paid,20,20,20,20",
      "Capex,30,30,30,30",
      "Cash,400,400,400,400",
      'Total debt,"3,000","3,000","3,000","3,000"',
      "Current assets,900,900,900,900",
      "Current liabilities,600,600,600,600",
      "Total equity,2000,2000,2000,2000[1]",
      "Note: Q3 figures are unaudited,,,,",
      "Memo: headroom per management,4.1x,,,",
      "",
    ].join("\n"),
  },

  /** Figures that can't all be right together. */
  unbalanced: {
    name: "Cash above current assets, EBITDA above revenue, debt negative",
    csv: HEAD + BODY({ Cash: [400, 400, 400, 1000], EBITDA: [250, 250, 250, 1200], "Total debt": [3000, 3000, 3000, "(3,000)"] }),
  },

  /** The last quarter was pasted in full figures into a thousands sheet. */
  unitsMixUp: {
    name: "Last quarter in full figures in a thousands sheet",
    csv: "Units,thousands\n" + HEAD + BODY({ Revenue: [1000, 1000, 1000, 1000000], EBITDA: [250, 250, 250, 250000] }),
  },

  /** Period names instead of dates. */
  quarterNames: {
    name: "Quarter names instead of dates",
    csv: "Period end,Q1 2026,Q2 2026,Q3 2026,Q4 2026\nMonths in period,3,3,3,3\n" + BODY(),
  },
} satisfies Record<string, GoldenPack>
