"use client"

import { useEffect, useRef, useTransition, type FormEvent } from "react"

type Result = { ok?: boolean; success?: string } | undefined | null

/**
 * Submits a form through a useActionState dispatcher without React's automatic
 * form reset, so a refused submission keeps everything the user typed. The form
 * is cleared only after a successful save, as before.
 */
export function useFormSubmit<S extends Result>(dispatch: (fd: FormData) => void, state: S, opts: { resetOnSuccess?: boolean; onSuccess?: () => void } = {}) {
  const ref = useRef<HTMLFormElement>(null)
  const [, startTransition] = useTransition()
  const { resetOnSuccess = true, onSuccess } = opts
  useEffect(() => {
    const ok = Boolean(state && (state.ok === true || typeof state.success === "string"))
    if (!ok) return
    if (resetOnSuccess) ref.current?.reset()
    onSuccess?.()
    // Runs once per new result object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null
    const fd = new FormData(e.currentTarget, submitter)
    startTransition(() => dispatch(fd))
  }
  return [ref, onSubmit] as const
}
