"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"
import { CommandDialog, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { navFor, type NavItem } from "@/components/nav-config"

export function CommandPalette({ perspective, extra = [] }: { perspective: "borrower" | "lender"; extra?: NavItem[] }) {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const { setTheme } = useTheme()

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const go = (url: string) => {
    setOpen(false)
    router.push(url)
  }

  const nav = navFor(perspective)
  const groups: Array<[string, NavItem[]]> = [
    ["Monitor", nav.monitor],
    ["Facilities and data", nav.setup],
    ...(extra.length ? ([["Facilities", extra]] as Array<[string, NavItem[]]>) : []),
    ["Account", nav.secondary],
  ]

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command>
        <CommandInput placeholder="Go to a page or facility" />
        <CommandList>
          <CommandEmpty>No matches.</CommandEmpty>
          {groups.map(([label, items]) => (
            <CommandGroup key={label} heading={label}>
              {items.map((item) => (
                <CommandItem key={item.url} value={`${item.title} ${item.keywords ?? ""}`} onSelect={() => go(item.url)}>
                  {item.icon}
                  {item.title}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          <CommandSeparator />
          <CommandGroup heading="Theme">
            <CommandItem value="theme light" onSelect={() => { setTheme("light"); setOpen(false) }}><SunIcon /> Light</CommandItem>
            <CommandItem value="theme dark" onSelect={() => { setTheme("dark"); setOpen(false) }}><MoonIcon /> Dark</CommandItem>
            <CommandItem value="theme system" onSelect={() => { setTheme("system"); setOpen(false) }}><MonitorIcon /> System</CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
