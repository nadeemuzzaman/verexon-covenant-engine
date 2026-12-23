"use client"

import { Fragment } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

const labelMap: Record<string, string> = {
  dashboard: "Overview",
  facilities: "Facilities",
  borrowers: "Borrowers",
  financials: "Financial inputs",
  tests: "Test calendar",
  certificates: "Compliance certificates",
  forecast: "Forward headroom",
  shared: "Shared with me",
  activity: "Activity",
  help: "Definitions and help",
  settings: "Settings",
  admin: "Clients and access",
  suite: "Suite home",
  new: "New",
}

export function DynamicBreadcrumb() {
  const pathname = usePathname()
  const segments = pathname.split("/").filter(Boolean)

  if (segments.length === 0) return null

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {segments.map((segment, index) => {
          const href = "/" + segments.slice(0, index + 1).join("/")
          const label =
            labelMap[segment] ||
            (/^[0-9a-f-]{36}$/i.test(segment) ? "Detail" : "") ||
            segment
              .split("-")
              .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
              .join(" ")
          const isLast = index === segments.length - 1

          return (
            <Fragment key={href}>
              <BreadcrumbItem className={index === 0 && segments.length > 1 ? "hidden md:block" : undefined}>
                {isLast ? (
                  <BreadcrumbPage>{label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink render={<Link href={href} />}>{label}</BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {!isLast && <BreadcrumbSeparator className="hidden md:block" />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
