import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PK Ledger — General Ledger Multi-Daerah",
  description: "SaaS General Ledger multi-company PT. PK",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
