// Single source for navigation: the sidebar and the command palette both read
// from here, so a page can't exist in one and be missing from the other.

import {
  BookOpenIcon,
  Building2Icon,
  CalendarClockIcon,
  FileCheck2Icon,
  HistoryIcon,
  HandshakeIcon,
  TrendingUpIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  SettingsIcon,
  TableIcon,
} from "lucide-react"

export type NavItem = { title: string; url: string; icon: React.ReactNode; keywords?: string }

export function navFor(perspective: "borrower" | "lender") {
  return {
    monitor: [
      { title: perspective === "lender" ? "Portfolio overview" : "Overview", url: "/dashboard", icon: <LayoutDashboardIcon />, keywords: "home summary headroom breach watch" },
      { title: "Test calendar", url: "/tests", icon: <CalendarClockIcon />, keywords: "schedule due dates results history" },
      { title: "Compliance certificates", url: "/certificates", icon: <FileCheck2Icon />, keywords: "certificate sign off approve print lender" },
      { title: "Forward headroom", url: "/forecast", icon: <TrendingUpIcon />, keywords: "forecast scenario projection downside headroom forward certificate" },
      { title: "Shared with me", url: "/shared", icon: <HandshakeIcon />, keywords: "lender shared workspace invitation submitted certificates accept return" },
    ],
    setup: [
      ...(perspective === "lender" ? [{ title: "Borrowers", url: "/borrowers", icon: <Building2Icon />, keywords: "companies portfolio" }] : []),
      { title: "Facilities and covenants", url: "/facilities", icon: <LandmarkIcon />, keywords: "loan facility covenant threshold step down cure" },
      { title: "Financial inputs", url: "/financials", icon: <TableIcon />, keywords: "upload template ebitda debt periods data quality review" },
      { title: "Activity", url: "/activity", icon: <HistoryIcon />, keywords: "audit trail log changes" },
    ],
    secondary: [
      { title: "Settings", url: "/settings", icon: <SettingsIcon />, keywords: "account workspace units shortcuts platform" },
      { title: "Definitions and help", url: "/help", icon: <BookOpenIcon />, keywords: "glossary formula leverage dscr support" },
    ],
  } satisfies Record<string, NavItem[]>
}
