import Link from "next/link"
import { UploadCloudIcon } from "lucide-react"

export function EmptyPanel({ title, body, href = "/financials", ctaLabel = "Add financial inputs", cta = true }: { title: string; body: string; href?: string; ctaLabel?: string; cta?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{body}</p>
      {cta && (
        <Link href={href} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <UploadCloudIcon className="size-4" /> {ctaLabel}
        </Link>
      )}
    </div>
  )
}
