import { z } from "zod";
import { HttpError, json, withTelemetry } from "@/lib/api";
import { manualMatch } from "@/lib/repo";

export const dynamic = "force-dynamic";

const body = z.object({
  lineId: z.string().min(1),
  paymentIds: z.array(z.string().min(1)).min(1).max(50),
});

export const POST = withTelemetry("/api/match", async (req) => {
  const input = body.parse(await req.json().catch(() => {
    throw new HttpError(400, "Body must be JSON");
  }));
  try {
    return json(await manualMatch(input.lineId, input.paymentIds));
  } catch (e) {
    const m = (e as Error).message;
    if (/not found|Unknown payment/.test(m)) throw new HttpError(404, m);
    if (/already reconciled/.test(m)) throw new HttpError(409, m);
    throw e;
  }
});
