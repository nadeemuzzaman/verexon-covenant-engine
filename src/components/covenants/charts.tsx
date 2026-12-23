"use client"

import { niceScale } from "@/lib/chart-scale"
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ANIM, GRID } from "@/components/charts/theme"
import { useMoney } from "@/components/providers/format-provider"
import { ChartOrTable } from "@/components/charts/chart-or-table"
import { STATUS_LABEL } from "@/lib/covenants/engine-labels"
import { fmtDate } from "@/lib/covenants/format"
import type { TestStatus } from "@/lib/covenants/types"

const STATUS_FILL: Record<TestStatus, string> = {
  pass: "var(--positive)",
  cured: "var(--positive)",
  watch: "var(--warning)",
  breach: "var(--negative)",
  waived: "var(--chart-other)",
  not_available: "var(--chart-other)",
  upcoming: "var(--chart-other)",
}

/** Tooltip per design spec 9.2: surface, line border, 12px radius, tabular figures. */
const tooltipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  color: "var(--text-body)",
  fontSize: 12,
  fontVariantNumeric: "tabular-nums",
  boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
}
const TICK = { fontSize: 11, fill: "var(--text-muted)" }

export type HeadroomDatum = { name: string; headroom: number; status: TestStatus; detail: string }

/** Ranked horizontal bars: headroom against each covenant at its latest test, tightest first. */
export function HeadroomChart({ data, buffer }: { data: HeadroomDatum[]; buffer: number }) {
  const rows = [...data].sort((a, b) => a.headroom - b.headroom).slice(0, 14)
  const scale = niceScale(Math.min(0, ...rows.map((r) => r.headroom)), Math.max(buffer + 0.05, ...rows.map((r) => r.headroom)))
  const height = Math.max(160, rows.length * 34 + 40)
  const table = {
    caption: "Headroom against each covenant at its latest test, tightest first",
    headers: ["Covenant", "Headroom", "Status", "Detail"],
    numeric: [false, true, false, false],
    rows: rows.map((r) => [r.name, `${(r.headroom * 100).toFixed(1)}%`, STATUS_LABEL[r.status], r.detail]),
  }
  return (
    <ChartOrTable table={table}>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 44, top: 20, bottom: 8 }}>
            <CartesianGrid horizontal={false} vertical stroke="var(--line)" />
            <XAxis type="number" tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={TICK} axisLine={false} tickLine={false} domain={[scale.lo, scale.hi]} ticks={scale.ticks} />
            <YAxis type="category" dataKey="name" width={210} tick={{ fontSize: 12, fill: "var(--text-body)" }} axisLine={false} tickLine={false} />
            <ReferenceLine x={0} stroke="var(--text-muted)" strokeWidth={1} />
            <ReferenceLine x={buffer} stroke="var(--warning)" strokeDasharray="4 4" label={{ value: "Watch", position: "top", fontSize: 10, fill: "var(--warning)" }} />
            <Tooltip
              cursor={{ fill: "var(--hover)" }}
              contentStyle={tooltipStyle}
              formatter={(v, _n, item) => [`${(Number(v) * 100).toFixed(1)}% headroom`, (item?.payload as HeadroomDatum)?.detail]}
            />
            <Bar dataKey="headroom" radius={[0, 2, 2, 0]} barSize={16} {...ANIM}>
              {rows.map((r) => (
                <Cell key={r.name} fill={STATUS_FILL[r.status]} />
              ))}
              <LabelList dataKey="headroom" position="right" formatter={(v: unknown) => `${Math.round(Number(v) * 100)}%`} style={{ fontSize: 11, fill: "var(--text-body)", fontVariantNumeric: "tabular-nums" }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartOrTable>
  )
}

export type TrendDatum = { date: string; actual: number | null; projected: number | null; threshold: number }

/**
 * One covenant over time (design spec 9.1): the result as a line, the
 * threshold in force as a dashed step line, the breach zone lightly shaded,
 * projections dashed. Points show only on hover and on the latest value,
 * which is labelled at the line end.
 */
export function TrendChart({ data, kind, operator }: { data: TrendDatum[]; kind: "ratio" | "amount"; operator: "max" | "min" }) {
  const money = useMoney()
  const fmt = (v: number) => (kind === "ratio" ? `${v.toFixed(2)}x` : money.fmtAxis(v))
  const fmtFull = (v: number) => (kind === "ratio" ? `${v.toFixed(2)}x` : money.fmtCurrency(v))
  const short = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`)
    return `${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${String(d.getUTCFullYear()).slice(2)}`
  }
  const values = data.flatMap((d) => [d.actual, d.projected, d.threshold]).filter((v): v is number => v !== null && Number.isFinite(v))
  const scale = niceScale(Math.min(0, ...values), values.length ? Math.max(...values) * 1.1 : 1, 5)
  const top = scale.hi
  const bottom = scale.lo
  const rows = data.map((d) => ({ ...d, band: operator === "max" ? [d.threshold, top] : [bottom, d.threshold] }))
  const lastActual = rows.reduce((at, d, i) => (d.actual !== null ? i : at), -1)
  const lastProjected = rows.reduce((at, d, i) => (d.projected !== null ? i : at), -1)
  const endDot = (index: number, key: "actual" | "projected") =>
    function EndDot(props: { cx?: number; cy?: number; index?: number; value?: number | null }) {
      if (props.index !== index || props.cx === undefined || props.cy === undefined || props.value === null || props.value === undefined) return <g key={`${key}-${props.index}`} />
      return (
        <g key={`${key}-${props.index}`}>
          <circle cx={props.cx} cy={props.cy} r={3.5} fill="var(--chart-1)" />
          <text x={props.cx + 8} y={props.cy + 4} fontSize={11} fill="var(--chart-1)" style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(props.value)}</text>
        </g>
      )
    }
  const table = {
    caption: `Covenant result against its ${operator === "max" ? "maximum" : "minimum"} threshold by test date`,
    headers: ["Test date", "Result", "Projected", "Threshold"],
    numeric: [false, true, true, true],
    rows: data.map((d) => [fmtDate(d.date), d.actual === null ? "" : fmtFull(d.actual), d.projected === null ? "" : fmtFull(d.projected), fmtFull(d.threshold)]),
  }
  return (
    <ChartOrTable table={table}>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ left: 4, right: 48, top: 12, bottom: 4 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="date" tickFormatter={short} tick={TICK} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={fmt} tick={TICK} axisLine={false} tickLine={false} width={64} domain={[bottom, top]} ticks={scale.ticks} allowDataOverflow />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(l) => `Test date ${l}`}
              formatter={(v, name) => [fmtFull(Number(v)), name === "threshold" ? `Threshold (${operator === "max" ? "maximum" : "minimum"})` : name === "actual" ? "Result" : "Projected"]}
            />
            <Area type="stepAfter" dataKey="band" tooltipType="none" stroke="none" fill="var(--negative)" fillOpacity={0.08} isAnimationActive={false} activeDot={false} />
            <Line type="stepAfter" dataKey="threshold" stroke="var(--text-muted)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="actual" stroke="var(--chart-1)" strokeWidth={2} dot={endDot(lastProjected > lastActual ? -1 : lastActual, "actual")} connectNulls={false} {...ANIM} />
            <Line type="monotone" dataKey="projected" stroke="var(--chart-1)" strokeWidth={2} strokeDasharray="6 4" dot={endDot(lastProjected, "projected")} connectNulls {...ANIM} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartOrTable>
  )
}

export type ExposureDatum = { name: string; compliant: number; watch: number; breach: number; unknown: number }

/** Money axis with round ticks in the currency shown (ticks are given back in US dollars). */
function moneyScale(max: number, factor: number) {
  const s = niceScale(0, Math.max(1, max) * factor, 6)
  return { domain: [0, s.hi / factor] as [number, number], ticks: s.ticks.map((t) => t / factor) }
}

/** Lender view: outstanding exposure by borrower, split by the worst current status. */
export function ExposureChart({ data }: { data: ExposureDatum[] }) {
  const money = useMoney()
  const axis = moneyScale(Math.max(0, ...data.map((d) => d.compliant + d.watch + d.breach + d.unknown)), money.factor)
  const height = Math.max(140, data.length * 36 + 40)
  const table = {
    caption: "Outstanding exposure by borrower, split by the worst current covenant status",
    headers: ["Borrower", "Compliant", "Watch", "Breach", "Data needed"],
    numeric: [false, true, true, true, true],
    rows: data.map((d) => [d.name, money.fmtCurrency(d.compliant), money.fmtCurrency(d.watch), money.fmtCurrency(d.breach), money.fmtCurrency(d.unknown)]),
  }
  return (
    <ChartOrTable table={table}>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 8, bottom: 8 }}>
            <CartesianGrid horizontal={false} vertical stroke="var(--line)" />
            <XAxis type="number" tickFormatter={(v) => money.fmtAxis(v)} tick={TICK} axisLine={false} tickLine={false} domain={axis.domain} ticks={axis.ticks} />
            <YAxis type="category" dataKey="name" width={200} tick={{ fontSize: 12, fill: "var(--text-body)" }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [money.fmtCurrency(Number(v)), String(n)]} cursor={{ fill: "var(--hover)" }} />
            <Bar dataKey="compliant" name="Compliant" stackId="a" fill="var(--positive)" barSize={16} />
            <Bar dataKey="watch" name="Watch" stackId="a" fill="var(--warning)" barSize={16} />
            <Bar dataKey="breach" name="Breach" stackId="a" fill="var(--negative)" barSize={16} />
            <Bar dataKey="unknown" name="Data needed" stackId="a" fill="var(--chart-other)" barSize={16} radius={[0, 2, 2, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartOrTable>
  )
}

export type MaturityDatum = { year: string; outstanding: number; facilities: number }

/** Lender maturity wall: outstanding exposure by the year it matures. */
export function MaturityChart({ data, nearYear }: { data: MaturityDatum[]; nearYear: string }) {
  const money = useMoney()
  const axis = moneyScale(Math.max(0, ...data.map((d) => d.outstanding)), money.factor)
  const table = {
    caption: "Outstanding exposure by maturity year",
    headers: ["Maturity year", "Outstanding", "Facilities"],
    numeric: [false, true, true],
    rows: data.map((d) => [d.year, money.fmtCurrency(d.outstanding), d.facilities]),
  }
  return (
    <ChartOrTable table={table}>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: 4, right: 12, top: 20, bottom: 4 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="year" tick={TICK} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => money.fmtAxis(v)} tick={TICK} axisLine={false} tickLine={false} width={64} domain={axis.domain} ticks={axis.ticks} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--hover)" }} formatter={(v, _n, item) => [money.fmtCurrency(Number(v)), `${(item?.payload as MaturityDatum)?.facilities ?? 0} facilities`]} />
            <Bar dataKey="outstanding" radius={[2, 2, 0, 0]} barSize={28} {...ANIM}>
              {data.map((d) => (
                <Cell key={d.year} fill={d.year <= nearYear ? "var(--warning)" : "var(--chart-1)"} />
              ))}
              <LabelList dataKey="outstanding" position="top" formatter={(v: unknown) => money.fmtCurrencyCompact(Number(v))} style={{ fontSize: 11, fill: "var(--text-body)", fontVariantNumeric: "tabular-nums" }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartOrTable>
  )
}
