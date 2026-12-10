/**
 * Stress test with a documented load ramp against the running server (npm run start).
 *
 * Two endpoints, each ramped by doubling the number of concurrent connections, 10 s per step:
 *   - GET  /api/report/balances           SQL aggregation over all sales and payments (read path)
 *   - POST /api/reconcile {persist:false} full reconciliation in memory (CPU-heavy path)
 * After the highest step one more step at 1 connection measures recovery.
 * Breaking point = first step where the failure rate exceeds 1% or p99 latency exceeds 2 s.
 * The whole ramp is repeated REPS times (default 3). Server memory comes from /api/telemetry.
 *
 * Usage: BASE_URL=http://localhost:3100 REPS=3 npx tsx benchmarks/stress.ts [--quick]
 */
import autocannon from "autocannon";
import { environment, summarise, writeCsv } from "./common";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const REPS = Number(process.env.REPS ?? 3);
const QUICK = process.argv.includes("--quick");
const DURATION = QUICK ? 4 : 10;

const targets = [
  { name: "balances", path: "/api/report/balances", method: "GET" as const, body: undefined, steps: [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] },
  { name: "reconcile-dry-run", path: "/api/reconcile", method: "POST" as const, body: JSON.stringify({ persist: false }), steps: [1, 2, 4, 8, 16, 32, 64, 128, 256] },
];

async function serverMemory(): Promise<number> {
  try {
    const s = await (await fetch(`${BASE}/api/telemetry?window=10`)).json();
    return s.rssMb;
  } catch {
    return NaN;
  }
}

function step(url: string, method: "GET" | "POST", body: string | undefined, connections: number) {
  return new Promise<autocannon.Result>((resolve, reject) => {
    autocannon(
      { url, method, body, headers: { "content-type": "application/json" }, connections, duration: DURATION, timeout: 10 },
      (err, res) => (err ? reject(err) : resolve(res)),
    );
  });
}

async function main() {
  try {
    const h = await fetch(`${BASE}/api/health`);
    if (!h.ok) throw new Error(`health ${h.status}`);
  } catch (e) {
    console.error(`Server at ${BASE} is not reachable (${(e as Error).message}). Start it with: npm run start`);
    process.exit(1);
  }
  environment();
  const rows: Record<string, unknown>[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const t of targets) {
      const steps = QUICK ? t.steps.filter((c) => c <= 64) : t.steps;
      for (const [i, connections] of [...steps, 1].entries()) {
        const phase = i === steps.length ? "recovery" : "ramp";
        const r = await step(`${BASE}${t.path}`, t.method, t.body, connections);
        const total = r.requests.total + r.errors + r.timeouts;
        const failed = r.errors + r.timeouts + r.non2xx;
        const row = {
          rep,
          endpoint: t.name,
          phase,
          connections,
          duration_s: DURATION,
          requests: r.requests.total,
          throughput_rps: r.requests.average,
          latency_p50_ms: r.latency.p50,
          latency_p90_ms: r.latency.p90,
          latency_p99_ms: r.latency.p99,
          latency_max_ms: r.latency.max,
          errors: r.errors,
          timeouts: r.timeouts,
          non2xx: r.non2xx,
          failure_rate: total === 0 ? 0 : failed / total,
          server_rss_mb: await serverMemory(),
        };
        rows.push(row);
        console.log(
          `rep ${rep} ${t.name.padEnd(18)} ${phase.padEnd(8)} c=${String(connections).padStart(4)}  ${row.throughput_rps.toFixed(0).padStart(6)} req/s  p50 ${row.latency_p50_ms.toFixed(0).padStart(5)} ms  p99 ${row.latency_p99_ms.toFixed(0).padStart(5)} ms  fail ${(row.failure_rate * 100).toFixed(2)}%  rss ${row.server_rss_mb.toFixed(0)} MB`,
        );
        await new Promise((res) => setTimeout(res, 2000)); // let queues drain between steps
      }
    }
  }
  writeCsv("stress_runs.csv", rows);
  const summary = summarise(rows, ["endpoint", "phase", "connections"], ["throughput_rps", "latency_p50_ms", "latency_p99_ms", "failure_rate", "server_rss_mb"]);
  writeCsv("stress_summary.csv", summary);
  for (const t of targets) {
    const broken = summary.find(
      (s) => s.endpoint === t.name && s.phase === "ramp" && ((s.failure_rate_mean as number) > 0.01 || (s.latency_p99_ms_mean as number) > 2000),
    );
    console.log(`Breaking point ${t.name}: ${broken ? `${broken.connections} connections` : "not reached within the ramp"}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
