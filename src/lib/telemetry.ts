/**
 * Server-side telemetry: every API request is timed and recorded with its status and the
 * process memory at that moment. Records go to an in-memory ring buffer (live dashboard)
 * and are appended once per second to results/telemetry/server-<date>.csv (raw data for the paper).
 */
import { existsSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export interface RequestRecord {
  ts: number; // epoch ms when the request finished
  route: string;
  method: string;
  status: number;
  latencyMs: number;
  rssMb: number;
  heapMb: number;
}

const CAPACITY = 20_000;

interface TelemetryState {
  buffer: RequestRecord[];
  pending: string[];
  flushing: boolean;
  timer?: NodeJS.Timeout;
  startedAt: number;
}

const g = globalThis as unknown as { __telemetry?: TelemetryState };
const state: TelemetryState = (g.__telemetry ??= {
  buffer: [],
  pending: [],
  flushing: false,
  startedAt: Date.now(),
});

const CSV_DIR = path.join(process.cwd(), "results", "telemetry");
const CSV_HEADER = "ts_iso,route,method,status,latency_ms,rss_mb,heap_mb\n";

function csvFile(): string {
  return path.join(CSV_DIR, `server-${new Date().toISOString().slice(0, 10)}.csv`);
}

async function flush() {
  if (state.flushing || state.pending.length === 0) return;
  state.flushing = true;
  const lines = state.pending.splice(0, state.pending.length).join("");
  try {
    await mkdir(CSV_DIR, { recursive: true });
    const file = csvFile();
    await appendFile(file, (existsSync(file) ? "" : CSV_HEADER) + lines);
  } catch (error) {
    console.error("[telemetry] could not write CSV:", (error as Error).message);
  } finally {
    state.flushing = false;
  }
}

if (!state.timer && process.env.TELEMETRY_CSV !== "0") {
  state.timer = setInterval(flush, 1000);
  state.timer.unref?.();
}

export function record(entry: Omit<RequestRecord, "ts" | "rssMb" | "heapMb">) {
  const mem = process.memoryUsage();
  const rec: RequestRecord = {
    ...entry,
    ts: Date.now(),
    rssMb: mem.rss / 1048576,
    heapMb: mem.heapUsed / 1048576,
  };
  state.buffer.push(rec);
  if (state.buffer.length > CAPACITY) state.buffer.splice(0, state.buffer.length - CAPACITY);
  state.pending.push(
    `${new Date(rec.ts).toISOString()},${rec.route},${rec.method},${rec.status},${rec.latencyMs.toFixed(3)},${rec.rssMb.toFixed(1)},${rec.heapMb.toFixed(1)}\n`,
  );
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

/** Aggregates over the last `windowSec` seconds, plus a per-second series for the charts. */
export function snapshot(windowSec = 60) {
  const now = Date.now();
  const since = now - windowSec * 1000;
  const recent = state.buffer.filter((r) => r.ts >= since);
  const latencies = recent.map((r) => r.latencyMs).sort((a, b) => a - b);
  const errors = recent.filter((r) => r.status >= 500).length;
  const last5 = recent.filter((r) => r.ts >= now - 5000);

  const series: { t: number; rps: number; p95: number; errors: number }[] = [];
  for (let s = windowSec - 1; s >= 0; s--) {
    const from = now - (s + 1) * 1000;
    const to = now - s * 1000;
    const slice = recent.filter((r) => r.ts >= from && r.ts < to);
    const lat = slice.map((r) => r.latencyMs).sort((a, b) => a - b);
    series.push({
      t: to,
      rps: slice.length,
      p95: percentile(lat, 0.95),
      errors: slice.filter((r) => r.status >= 500).length,
    });
  }
  const mem = process.memoryUsage();
  return {
    windowSec,
    requests: recent.length,
    throughputRps: last5.length / 5,
    p50: percentile(latencies, 0.5),
    p95: percentile(latencies, 0.95),
    p99: percentile(latencies, 0.99),
    errorRate: recent.length === 0 ? 0 : errors / recent.length,
    rssMb: mem.rss / 1048576,
    heapMb: mem.heapUsed / 1048576,
    uptimeSec: Math.round((now - state.startedAt) / 1000),
    series,
  };
}
