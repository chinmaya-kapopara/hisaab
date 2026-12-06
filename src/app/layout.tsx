import type { Metadata } from "next";
import "./globals.css";
import "./auth-screen.css";

export const metadata: Metadata = {
  title: "Hisaab — AI-Powered Bank & Family Transactions Ledger",
  description: "AI-powered bank transactions tracker with multi-account Gmail sync, password-protected PDF unlock, Auto-Sweep ledger, and family sharing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
        {children}
      </body>
    </html>
  );
}
