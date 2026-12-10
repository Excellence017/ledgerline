import { NextResponse } from "next/server";
import { snapshot } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

/** Not wrapped in withTelemetry on purpose: polling the dashboard must not pollute the data. */
export async function GET(req: Request) {
  const windowSec = Math.min(300, Math.max(10, Number(new URL(req.url).searchParams.get("window") ?? 60)));
  return NextResponse.json(snapshot(windowSec));
}
