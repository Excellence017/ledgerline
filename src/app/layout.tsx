import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ledgerline Demo",
  description: "Payment reconciliation and agent ledger (synthetic data)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <nav className="nav">
            <div className="brand">LEDGERLINE</div>
            <div className="sub">Demo · synthetic data only</div>
            <a href="/">Dashboard</a>
            <a href="/bank">Bank statement</a>
            <a href="/queue">Manual queue</a>
            <a href="/agents">Agents &amp; balances</a>
            <a href="/telemetry">Live telemetry</a>
          </nav>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
