import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme/ThemeProvider";

export const metadata: Metadata = {
  title: "RemediateHQ | Control Evidence & Compliance Assurance Platform",
  description:
    "RemediateHQ — Closed-loop control evidence management, decoupled operating effectiveness testing, CAPA remediation, and strict session governance.",
  icons: {
    icon: "/brand/rhq-project-emblem-3d.jpg",
    apple: "/brand/rhq-project-emblem-3d.jpg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark w-full max-w-none overflow-x-clip"
      suppressHydrationWarning
    >
      <body className="relative min-h-screen min-h-dvh w-full max-w-none overflow-x-clip bg-[#FAFAFA] font-sans selection:bg-emerald-500/20 selection:text-emerald-300 dark:bg-[#0A0A0D]">
        {/* Single GPU-composited Option A Amber-Crystal Cube Prism backdrop shared smoothly across all pages */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none transform-gpu will-change-transform"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/rhq-hero-logo-3d.jpg"
            alt=""
            loading="eager"
            decoding="async"
            className="h-full w-full object-cover object-center opacity-[0.14] transition-opacity duration-300 dark:opacity-[0.58]"
          />
          {/* Light Enterprise alabaster scrim */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#FAFAFA]/92 via-[#FAFAFA]/82 to-[#FAFAFA]/88 dark:hidden" />
          {/* Dark Command-Center Option A radial obsidian vignette — keeps left typography ultra-crisp while letting center-right crystal cube glow */}
          <div
            className="absolute inset-0 hidden dark:block"
            style={{
              background:
                "radial-gradient(ellipse 68% 68% at 56% 48%, rgba(10, 10, 13, 0.14) 0%, rgba(10, 10, 13, 0.62) 60%, rgba(10, 10, 13, 0.90) 100%)",
            }}
          />
        </div>

        <div className="relative z-10 min-h-screen min-h-dvh w-full">
          <ThemeProvider>{children}</ThemeProvider>
        </div>
      </body>
    </html>
  );
}
