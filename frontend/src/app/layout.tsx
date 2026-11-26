import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme/ThemeProvider";

export const metadata: Metadata = {
  title: "RemediateHQ | Control Evidence & Compliance Assurance Platform",
  description:
    "GRC208 Capstone Platform (PayBridge NG) — Closed-loop control evidence management, decoupled effectiveness testing, CAPA remediation, and strict session governance.",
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
      <body className="min-h-screen min-h-dvh w-full max-w-none overflow-x-clip font-sans selection:bg-emerald-500/20 selection:text-emerald-300">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}

