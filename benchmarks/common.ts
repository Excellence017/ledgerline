/** Shared helpers for the benchmark scripts: CSV output and environment capture. */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe } from "../src/core/metrics";

export const RESULTS = path.join(process.cwd(), "results");
mkdirSync(RESULTS, { recursive: true });

export function writeCsv(name: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const cols = Object.keys(rows[0]);
  const fmt = (v: unknown) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toPrecision(8)) : String(v ?? ""));
  const text = [cols.join(","), ...rows.map((r) => cols.map((c) => fmt(r[c])).join(","))].join("\n") + "\n";
  writeFileSync(path.join(RESULTS, name), text);
  console.log(`  wrote results/${name} (${rows.length} rows)`);
}

/** Group rows by `keys` and summarise every numeric column in `metrics` as mean, sd, ci95, median. */
export function summarise(rows: Record<string, unknown>[], keys: string[], metrics: string[]) {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const k = keys.map((x) => r[x]).join("\u0000");
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: Record<string, unknown>[] = [];
  for (const g of groups.values()) {
    const row: Record<string, unknown> = {};
    for (const k of keys) row[k] = g[0][k];
    row.n = g.length;
    for (const m of metrics) {
      const s = describe(g.map((x) => Number(x[m])));
      row[`${m}_mean`] = s.mean;
      row[`${m}_sd`] = s.sd;
      row[`${m}_ci95`] = s.ci95;
      row[`${m}_median`] = s.median;
    }
    out.push(row);
  }
  return out;
}

export function environment() {
  const safe = (cmd: string) => {
    try {
      return execSync(cmd, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    } catch {
      return "n/a";
    }
  };
  const pkg = JSON.parse(require("node:fs").readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
  const env = {
    capturedAt: new Date().toISOString(),
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    cpu: os.cpus()[0]?.model ?? "n/a",
    logicalCores: os.cpus().length,
    totalMemoryGb: +(os.totalmem() / 1024 ** 3).toFixed(1),
    node: process.version,
    postgres: safe("psql --version"),
    next: pkg.dependencies.next,
    prisma: pkg.dependencies["@prisma/client"],
    network: "loopback (client and server on the same machine)",
  };
  writeFileSync(path.join(RESULTS, "environment.json"), JSON.stringify(env, null, 2));
  return env;
}

export function gc() {
  (globalThis as unknown as { gc?: () => void }).gc?.();
}

export function heapMb() {
  return process.memoryUsage().heapUsed / 1048576;
}
