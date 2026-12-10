/**
 * Scalability of the matcher: latency, throughput and heap as the workload grows from ~700 to
 * ~45,000 bank lines. Indexed engine vs linear-scan engine (ablation of blocking) vs baseline.
 * 10 runs per size. Run with --expose-gc for meaningful heap numbers.
 */
import { generateDataset } from "../src/core/generator";
import { createRuleEngine, createSpreadsheetBaseline, FULL_RULES, toInput } from "../src/core/reconcile";
import { environment, gc, heapMb, summarise, writeCsv } from "./common";

const RUNS = Number(process.env.RUNS ?? 10);
const SIZES = [10, 20, 40, 80, 160, 320, 640];
const LINEAR_MAX_AGENTS = 160; // O(P*L): larger sizes take minutes per run
const engines = [
  { engine: createRuleEngine(FULL_RULES, "system-indexed"), maxAgents: Infinity },
  { engine: createRuleEngine({ ...FULL_RULES, useIndex: false }, "system-linear-scan"), maxAgents: LINEAR_MAX_AGENTS },
  { engine: createSpreadsheetBaseline("amount"), maxAgents: Infinity },
];
const rows: Record<string, unknown>[] = [];

environment();
console.log(`Scaling benchmark: sizes ${SIZES.join(", ")} agents, ${RUNS} runs each`);
for (const agents of SIZES) {
  for (let run = 1; run <= RUNS; run++) {
    const d = generateDataset({ seed: 1000 + run, agents });
    const input = toInput(d);
    for (const { engine, maxAgents } of engines) {
      if (agents > maxAgents) continue;
      if (run === 1) engine.reconcile(input); // warm-up
      gc();
      const h0 = heapMb();
      const t0 = performance.now();
      engine.reconcile(input);
      const ms = performance.now() - t0;
      const peak = heapMb() - h0;
      rows.push({
        agents,
        run,
        engine: engine.name,
        bank_lines: d.bankLines.length,
        payments: d.payments.length,
        latency_ms: ms,
        throughput_lines_per_s: d.bankLines.length / (ms / 1000),
        heap_delta_mb: peak,
      });
    }
  }
  console.log(`  ${agents} agents done`);
}
writeCsv("scaling_runs.csv", rows);
writeCsv("scaling_summary.csv", summarise(rows, ["engine", "agents"], ["bank_lines", "payments", "latency_ms", "throughput_lines_per_s", "heap_delta_mb"]));
