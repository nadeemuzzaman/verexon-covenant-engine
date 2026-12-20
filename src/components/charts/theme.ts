/**
 * One chart theme for every Recharts chart in the suite (design spec v2,
 * section 9.2): value-axis gridlines only in the line colour, muted ticks,
 * square-based bars with a 2px top radius, a visible zero line, and a short
 * draw-in animation.
 */
export const GRID = { vertical: false, stroke: "var(--line)" } as const

export const BAR_RADIUS: [number, number, number, number] = [2, 2, 0, 0]

export const ZERO_LINE = { y: 0, stroke: "var(--text-muted)", strokeWidth: 1 } as const

/** Charts draw in once, briefly (300ms). Recharts skips the animation when the system asks for reduced motion. */
export const ANIM = { animationDuration: 300 } as const
