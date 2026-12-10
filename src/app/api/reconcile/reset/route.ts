import { json, withTelemetry } from "@/lib/api";
import { resetReconciliation } from "@/lib/repo";

export const dynamic = "force-dynamic";

export const POST = withTelemetry("/api/reconcile/reset", async () => {
  await resetReconciliation();
  return json({ reset: true });
});
