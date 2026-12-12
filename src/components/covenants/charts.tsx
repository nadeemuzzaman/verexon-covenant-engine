"use client"

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { useMoney } from "@/components/providers/format-provider"
import type { TestStatus } from "@/lib/covenants/types"

const STATUS_FILL: Record<TestStatus, string> = {
  pass: "var(--positive)",
  cured: "var(--positive)",
  watch: "var(--warning)",
  breach: "var(--negative)",
  waived: "var(--muted-foreground)",
  not_available: "var(--muted-foreground)",
  upcoming: "var(--muted-foreground)",
}

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
  fontSize: 12,
}

export type HeadroomDatum = { name: string; headroom: number; status: TestStatus; detail: string }

/** Ranked horizontal bars: headroom against each covenant at its latest test, tightest first. */
export function HeadroomChart({ data, buffer }: { data: HeadroomDatum[]; buffer: number }) {
  const rows = [...data].sort((a, b) => a.headroom - b.headroom).slice(0, 14)
  const height = Math.max(160, rows.length * 34 + 40)
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24, top: 8, bottom: 8 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeOpacity={0.6} />
          <XAxis type="number" tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} domain={[(min: number) => Math.min(-0.1, min), (max: number) => Math.max(0.5, max)]} />
          <YAxis type="category" dataKey="name" width={210} tick={{ fontSize: 11, fill: "var(--foreground)" }} axisLine={false} tickLine={false} />
          <ReferenceLine x={0} stroke="var(--negative)" strokeWidth={1} />
          <ReferenceLine x={buffer} stroke="var(--warning)" strokeDasharray="4 4" label={{ value: "Watch", position: "top", fontSize: 10, fill: "var(--warning)" }} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            contentStyle={tooltipStyle}
            formatter={(v, _n, item) => [`${(Number(v) * 100).toFixed(1)}% headroom`, (item?.payload as HeadroomDatum)?.detail]}
          />
          <Bar dataKey="headroom" radius={[0, 3, 3, 0]} barSize={16}>
            {rows.map((r) => (
              <Cell key={r.name} fill={STATUS_FILL[r.status]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export type TrendDatum = { date: string; actual: number | null; projected: number | null; threshold: number }

/** One covenant over time: result as a line, threshold as a step line, projections dashed. */
export function TrendChart({ data, kind, operator }: { data: TrendDatum[]; kind: "ratio" | "amount"; operator: "max" | "min" }) {
  const money = useMoney()
  const fmt = (v: number) => (kind === "ratio" ? `${v.toFixed(2)}x` : money.fmtAxis(v))
  const fmtFull = (v: number) => (kind === "ratio" ? `${v.toFixed(2)}x` : money.fmtCurrency(v))
  const short = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`)
    return `${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${String(d.getUTCFullYear()).slice(2)}`
  }
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: 4, right: 16, top: 12, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
          <XAxis dataKey="date" tickFormatter={short} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmt} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={64} />
          <Tooltip
            contentStyle={tooltipStyle}
            labelFormatter={(l) => `Test date ${l}`}
            formatter={(v, name) => [fmtFull(Number(v)), name === "threshold" ? `Threshold (${operator === "max" ? "maximum" : "minimum"})` : name === "actual" ? "Result" : "Projected"]}
          />
          <Line type="stepAfter" dataKey="threshold" stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="actual" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="projected" stroke="var(--chart-1)" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3, strokeDasharray: "" }} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export type ExposureDatum = { name: string; compliant: number; watch: number; breach: number; unknown: number }

/** Lender view: outstanding exposure by borrower, split by the worst current status. */
export function ExposureChart({ data }: { data: ExposureDatum[] }) {
  const money = useMoney()
  const height = Math.max(140, data.length * 36 + 40)
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 8, bottom: 8 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeOpacity={0.6} />
          <XAxis type="number" tickFormatter={(v) => money.fmtAxis(v)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" width={200} tick={{ fontSize: 11, fill: "var(--foreground)" }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [money.fmtCurrency(Number(v)), String(n)]} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
          <Bar dataKey="compliant" name="Compliant" stackId="a" fill="var(--positive)" barSize={16} />
          <Bar dataKey="watch" name="Watch" stackId="a" fill="var(--warning)" barSize={16} />
          <Bar dataKey="breach" name="Breach" stackId="a" fill="var(--negative)" barSize={16} />
          <Bar dataKey="unknown" name="Data needed" stackId="a" fill="var(--muted-foreground)" barSize={16} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
