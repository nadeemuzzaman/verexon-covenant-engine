"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRightIcon, ArrowUpRightIcon, Building2Icon, CheckIcon, LayersIcon } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import type { SuiteNav } from "@/lib/suite"
import { openProductAction, switchCompanyAction } from "@/app/(dashboard)/suite-actions"

/**
 * Switch to another Verexon product or company. Shown only to users with more
 * than one of either; each product keeps its own name and address.
 */
export function SuiteSwitcher({ suite }: { suite: SuiteNav }) {
  const { isMobile } = useSidebar()
  const [pending, startTransition] = React.useTransition()
  const [error, setError] = React.useState<string | null>(null)
  const { products, groups, companies } = suite
  if (products.length === 0 && companies.length === 0) return null
  const label = companies.length > 0 ? "Switch company or product" : "Switch product"
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="sm" className="text-muted-foreground aria-expanded:bg-muted" disabled={pending} />}>
            <LayersIcon />
            <span className="truncate">{pending ? "Switching..." : label}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-60 rounded-lg" side={isMobile ? "bottom" : "right"} align="start" sideOffset={4}>
            {companies.length > 0 && (
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs text-muted-foreground">Companies</DropdownMenuLabel>
                {companies.map((c) => (
                  <DropdownMenuItem
                    key={c.id}
                    disabled={c.active || pending}
                    onClick={() =>
                      startTransition(async () => {
                        setError(null)
                        const res = await switchCompanyAction(c.id)
                        if (res?.error) setError(res.error)
                      })
                    }
                  >
                    <Building2Icon /> <span className="truncate">{c.name}</span>
                    {c.active && <CheckIcon className="ml-auto" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            )}
            {companies.length > 0 && products.length > 0 && <DropdownMenuSeparator />}
            {groups.map((g, i) => (
              <React.Fragment key={g.key}>
                {i > 0 && <DropdownMenuSeparator />}
                <DropdownMenuGroup aria-label={g.label}>
                  {g.products.length > 1 ? (
                    // Suite home (merge stage 3): same page in every product of the suite.
                    <DropdownMenuItem
                      className="text-xs font-medium text-muted-foreground"
                      aria-label={`${g.label} home`}
                      render={<Link href={`/suite?s=${g.key}`} />}
                    >
                      <span className="truncate">{g.label}</span>
                      <ArrowRightIcon className="ml-auto size-3.5!" />
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuLabel className="text-xs text-muted-foreground">{g.label}</DropdownMenuLabel>
                  )}
                  {g.products.map((p) =>
                    p.current ? (
                      <DropdownMenuItem key={p.key} disabled>
                        <span className="truncate">{p.name}</span>
                        <CheckIcon className="ml-auto" />
                      </DropdownMenuItem>
                    ) : p.via ? (
                      <DropdownMenuItem
                        key={p.key}
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            setError(null)
                            const res = await openProductAction(p.key, p.via!.id)
                            if (res?.error) setError(res.error)
                          })
                        }
                      >
                        <span className="truncate">
                          {p.name}
                          <span className="text-muted-foreground"> · {p.via.name}</span>
                        </span>
                        <ArrowUpRightIcon className="ml-auto" />
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem key={p.key} render={<a href={p.url} />}>
                        <span className="truncate">{p.name}</span>
                        <ArrowUpRightIcon className="ml-auto" />
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuGroup>
              </React.Fragment>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {error && <p className="px-2 pt-1 text-xs text-destructive" role="alert">{error}</p>}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
