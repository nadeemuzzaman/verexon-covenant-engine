import type { Metadata } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APPEARANCE_BOOT_SCRIPT } from "@/lib/appearance";
import "./globals.css";

// Verexon Design System v0: Manrope for UI text, DM Sans for display (titles,
// KPI values, chart titles). The font files (latin, variable weight, SIL Open
// Font License) live in ./fonts so builds never depend on reaching Google Fonts.
const manrope = localFont({
  src: "./fonts/manrope-latin.woff2",
  variable: "--font-manrope",
  weight: "200 800",
  display: "swap",
});

const display = localFont({
  src: "./fonts/dm-sans-latin.woff2",
  variable: "--font-display",
  weight: "400 700",
  display: "swap",
});

// Documents only (certificates and other exports): EB Garamond, design spec section 3.
const garamond = localFont({
  src: "./fonts/eb-garamond-latin.woff2",
  variable: "--font-garamond",
  weight: "400 600",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Verexon Covenant Engine",
  description: "Financial covenant monitoring for borrowers and lenders: tests, headroom, early warning and compliance certificates.",
  // A private client portal: keep it out of search engines.
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Per-request nonce from the proxy's Content-Security-Policy (src/lib/csp.ts).
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${display.variable} ${garamond.variable} ${geistMono.variable} h-full antialiased font-sans`}
      suppressHydrationWarning
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange nonce={nonce}>
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
