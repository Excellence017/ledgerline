import { json, withTelemetry } from "@/lib/api";
import { dbHealth } from "@/lib/repo";

export const dynamic = "force-dynamic";

export const GET = withTelemetry("/api/health", async () => {
  const dbMs = await dbHealth();
  return json({ status: "ok", dbMs, uptimeSec: Math.round(process.uptime()) });
});
