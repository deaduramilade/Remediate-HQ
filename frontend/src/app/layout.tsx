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
      <body className="relative min-h-screen min-h-dvh w-full max-w-none overflow-x-clip font-sans selection:bg-emerald-500/20 selection:text-emerald-300">
        {/* Global Option A Amber-Crystal Cube Prism Backdrop across all pages */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/rhq-hero-logo-3d.jpg"
            alt=""
            className="h-full w-full object-cover object-center opacity-[0.09] transition-opacity duration-300 dark:opacity-[0.20]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#FAFAFA]/85 via-[#FAFAFA]/90 to-[#FAFAFA]/96 dark:from-obsidian-950/75 dark:via-obsidian-950/82 dark:to-obsidian-950/94" />
        </div>

        <div className="relative z-10 min-h-screen min-h-dvh w-full">
          <ThemeProvider>{children}</ThemeProvider>
        </div>
      </body>
    </html>
  );
}
