export function FormMessage({ tone, children }: { tone: "error" | "success" | "info"; children: React.ReactNode }) {
  const cls =
    tone === "error"
      ? "border-negative/30 bg-negative/10 text-negative"
      : tone === "success"
        ? "border-positive/30 bg-positive/10 text-positive"
        : "border-border bg-muted/50 text-muted-foreground"
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-md border px-3 py-2 text-sm ${cls}`}>{children}</div>
}
