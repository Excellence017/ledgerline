import { json, withTelemetry } from "@/lib/api";
import { evaluateAgainstTruth } from "@/lib/evaluation";

export const dynamic = "force-dynamic";

export const GET = withTelemetry("/api/evaluation", async () => {
  return json((await evaluateAgainstTruth()) ?? { available: false });
});
