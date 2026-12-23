"use client"

import * as React from "react"
import Link from "next/link"
import { ShieldCheckIcon } from "lucide-react"
import { NavMain } from "@/components/nav-main"
import { BrandMark } from "@/components/brand-mark"
import { NavUser } from "@/components/nav-user"
import { navFor } from "@/components/nav-config"
import { SuiteSwitcher } from "@/components/suite-switcher"
import type { SuiteNav } from "@/lib/suite"
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  userEmail: string
  userName: string
  productName: string
  companyName?: string | null
  perspective: "borrower" | "lender"
  isAdmin?: boolean
  suite?: SuiteNav
}

export function AppSidebar({ userEmail, userName, productName, companyName, perspective, isAdmin = false, suite, ...props }: AppSidebarProps) {
  const nav = navFor(perspective)
  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/dashboard" />}>
              <BrandMark className="size-8" />
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-heading text-[13px] font-medium text-text-primary" title={productName}>{productName}</span>
                <span className="truncate text-xs text-muted-foreground">{companyName || "Covenant monitoring"}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {suite && <SuiteSwitcher suite={suite} />}
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={nav.monitor} label="Monitor" />
        <NavMain items={nav.setup} label={perspective === "lender" ? "Portfolio and data" : "Facilities and data"} />
        {isAdmin && <NavMain items={[{ title: "Clients and access", url: "/admin", icon: <ShieldCheckIcon /> }]} label="Verexon admin" />}
        <NavMain items={nav.secondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser email={userEmail} name={userName} />
      </SidebarFooter>
    </Sidebar>
  )
}
