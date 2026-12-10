import { json, withTelemetry } from "@/lib/api";
import { agentBalances } from "@/lib/repo";

export const dynamic = "force-dynamic";

export const GET = withTelemetry("/api/report/balances", async () => {
  const rows = await agentBalances();
  const totalDebt = rows.reduce((s, r) => s + r.debt, 0);
  return json({ agents: rows.length, totalDebt, rows });
});
