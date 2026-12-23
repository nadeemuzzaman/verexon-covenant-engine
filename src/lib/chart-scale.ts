// Round axis bounds and evenly spaced ticks (0, 1, 2, 3, 4 rather than 0, 2.00, 4.02),
// so a reader can line a bar or a point up with a gridline. Pure: tested in chart-scale.test.ts.

export function niceScale(min: number, max: number, maxTicks = 6): { lo: number; hi: number; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { lo: 0, hi: 1, ticks: [0, 1] }
  if (min > max) [min, max] = [max, min]
  const span = max - min || Math.abs(max) || 1
  const rough = span / Math.max(1, maxTicks - 1)
  const mag = 10 ** Math.floor(Math.log10(rough))
  const n = rough / mag
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
  const round = (v: number) => Number(v.toPrecision(12))
  const lo = round(Math.floor(min / step) * step)
  const hi = round(Math.ceil(max / step) * step)
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(round(v))
  return { lo, hi: hi === lo ? round(lo + step) : hi, ticks: ticks.length > 1 ? ticks : [lo, round(lo + step)] }
}
