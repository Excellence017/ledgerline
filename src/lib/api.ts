/**
 * Wrapper for every API route: measures latency, records telemetry, and turns any failure into a
 * clear JSON error with a log line instead of a crash. Known failure classes get their own status:
 *   400 invalid input (zod), 409 conflict (unique key), 503 database unavailable, 504 timeout.
 */
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { record } from "./telemetry";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

export function classifyError(error: unknown): { status: number; message: string; details?: unknown } {
  if (error instanceof HttpError) return { status: error.status, message: error.message, details: error.details };
  if (error instanceof ZodError) {
    return { status: 400, message: "Invalid input", details: error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return { status: 409, message: "Duplicate record (already imported)" };
    if (error.code === "P2024") return { status: 503, message: "Database connection pool timeout" };
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return { status: 503, message: "Database unavailable" };
  }
  const text = error instanceof Error ? error.message : String(error);
  if (/statement timeout|canceling statement/i.test(text)) return { status: 504, message: "Database query timed out" };
  if (/ECONNREFUSED|Can't reach database|connection/i.test(text)) return { status: 503, message: "Database unavailable" };
  return { status: 500, message: "Internal error" };
}

export function withTelemetry<C = unknown>(route: string, handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    const started = performance.now();
    let status = 500;
    try {
      const res = await handler(req, ctx);
      status = res.status;
      return res;
    } catch (error) {
      const info = classifyError(error);
      status = info.status;
      const level = info.status >= 500 ? "error" : "warn";
      console[level](
        JSON.stringify({ at: new Date().toISOString(), route, method: req.method, status, error: info.message, cause: error instanceof Error ? error.message.slice(0, 300) : String(error) }),
      );
      return NextResponse.json({ error: info.message, details: info.details }, { status: info.status });
    } finally {
      record({ route, method: req.method, status, latencyMs: performance.now() - started });
    }
  };
}

/** JSON with BigInt support (amounts are BIGINT in the database). */
export function json(data: unknown, init?: ResponseInit) {
  return new NextResponse(
    JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? Number(v) : v)),
    { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } },
  );
}
