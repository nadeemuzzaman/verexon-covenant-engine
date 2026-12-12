"use client"

import { DatabaseIcon, Trash2Icon } from "lucide-react"
import { clearSampleAction, loadSampleAction } from "@/app/(dashboard)/actions"
import { ActionButton } from "./action-button"

export function LoadSampleButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  return <ActionButton action={loadSampleAction} label="Load the sample portfolio" variant={variant} size="default" icon={<DatabaseIcon className="size-4" />} />
}

export function ClearSampleButton() {
  return (
    <ActionButton
      action={clearSampleAction}
      label="Remove sample data"
      confirm="Remove every sample borrower, facility, covenant and figure? Your own data is not touched."
      icon={<Trash2Icon className="size-3.5" />}
    />
  )
}
