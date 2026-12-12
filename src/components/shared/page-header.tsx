import { Badge } from "@/components/ui/badge"

export function PageHeader({
  title,
  description,
  period,
  isDemo,
  actions,
}: {
  title: string
  description: string
  period?: string
  isDemo?: boolean
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
          {period && <Badge variant="outline" className="font-normal tabular-nums">{period}</Badge>}
          {isDemo && <Badge variant="secondary" className="font-normal">Sample data</Badge>}
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
