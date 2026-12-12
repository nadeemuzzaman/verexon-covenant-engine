"use client"

import { createContext, useContext, useMemo } from "react"
import { DEFAULT_FORMAT_PREFS, makeMoneyFormatters, type FormatPrefs, type MoneyFormatters } from "@/lib/format-prefs"

const FormatContext = createContext<FormatPrefs>(DEFAULT_FORMAT_PREFS)

export function FormatProvider({ prefs, children }: { prefs: FormatPrefs; children: React.ReactNode }) {
  return <FormatContext.Provider value={prefs}>{children}</FormatContext.Provider>
}

/** Money formatters for the signed-in workspace's currency and display units. */
export function useMoney(): MoneyFormatters {
  const prefs = useContext(FormatContext)
  return useMemo(() => makeMoneyFormatters(prefs), [prefs])
}
