import { z } from "zod";
import { json, withTelemetry } from "@/lib/api";
import { runReconciliation } from "@/lib/repo";

export const dynamic = "force-dynamic";

const body = z.object({ persist: z.boolean().default(true) }).strict();

/** Runs the reconciliation engine on all open bank lines. persist=false is a dry run (stress test). */
export const POST = withTelemetry("/api/reconcile", async (req) => {
  const text = await req.text();
  const input = body.parse(text ? JSON.parse(text) : {});
  return json(await runReconciliation(input.persist));
});
