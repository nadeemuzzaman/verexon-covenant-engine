"use client"

import { useRouter } from "next/navigation"
import { Trash2Icon } from "lucide-react"
import {
  deleteBorrowerAction,
  deleteCovenantAction,
  deleteCureAction,
  deleteFacilityAction,
  deletePeriodAction,
} from "@/app/(dashboard)/actions"
import { ActionButton } from "./action-button"

const icon = <Trash2Icon className="size-3.5" />

export function DeleteFacilityButton({ id }: { id: string }) {
  const router = useRouter()
  return (
    <ActionButton
      variant="destructive"
      label="Delete facility"
      icon={icon}
      confirm="Delete this facility with all its covenants, cures and certificates? This can't be undone. The change is kept in the activity log."
      action={async () => {
        const r = await deleteFacilityAction(id)
        if (r.ok) router.push("/facilities")
        return r
      }}
    />
  )
}

export function DeleteCovenantButton({ id }: { id: string }) {
  return (
    <ActionButton
      variant="destructive"
      label="Delete covenant"
      icon={icon}
      confirm="Delete this covenant and its cures and waivers? To stop testing but keep the history, untick Active instead."
      action={() => deleteCovenantAction(id)}
    />
  )
}

export function DeleteCureButton({ id }: { id: string }) {
  return <ActionButton variant="ghost" size="xs" label="Remove" confirm="Remove this record? The test is recalculated without it." action={() => deleteCureAction(id)} />
}

export function DeletePeriodButton({ id }: { id: string }) {
  return <ActionButton variant="ghost" size="xs" label="Delete" icon={icon} confirm="Delete this period's figures? Tests that use it will need new figures." action={() => deletePeriodAction(id)} />
}

export function DeleteBorrowerButton({ id }: { id: string }) {
  return (
    <ActionButton
      variant="ghost"
      size="xs"
      label="Delete"
      icon={icon}
      confirm="Delete this borrower with all its facilities, covenants, figures and certificates? This can't be undone."
      action={() => deleteBorrowerAction(id)}
    />
  )
}
