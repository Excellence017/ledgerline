/**
 * Diagnostic experiment 2 (ablation): switch off one rule of the engine at a time and measure
 * what it costs in precision, recall and manual workload. 30 seeds, default workload.
 */
import { generateDataset } from "../src/core/generator";
import { matchMetrics } from "../src/core/metrics";
import { createRuleEngine, FULL_RULES, type RuleOptions, toInput } from "../src/core/reconcile";
import { environment, summarise, writeCsv } from "./common";

const RUNS = Number(process.env.RUNS ?? 30);
const variants: [string, Partial<RuleOptions>][] = [
  ["full", {}],
  ["no-tin", { useTin: false }],
  ["no-agent-code", { useAgentCode: false }],
  ["no-fee-model", { useFeeModel: false }],
  ["no-batching", { useBatching: false }],
  ["no-windows", { useWindows: false }],
  ["greedy (no uniqueness)", { requireUnique: false }],
];
const rows: Record<string, unknown>[] = [];

environment();
console.log(`Ablation: ${variants.length} variants x ${RUNS} seeds`);
for (let seed = 1; seed <= RUNS; seed++) {
  const d = generateDataset({ seed });
  for (const [name, change] of variants) {
    const engine = createRuleEngine({ ...FULL_RULES, ...change }, name);
    const t0 = performance.now();
    const { decisions } = engine.reconcile(toInput(d));
    const ms = performance.now() - t0;
    const m = matchMetrics(decisions, d.truth);
    rows.push({ seed, variant: name, precision: m.precision, recall: m.recall, f1: m.f1, automation_rate: m.automationRate, manual_workload: m.manualWorkload, wrong_auto_lines: m.wrongAutoLines, queue_lines: m.queueLines, latency_ms: ms });
  }
}
writeCsv("ablation_runs.csv", rows);
const summary = summarise(rows, ["variant"], ["precision", "recall", "f1", "automation_rate", "manual_workload", "wrong_auto_lines", "queue_lines", "latency_ms"]);
writeCsv("ablation_summary.csv", summary);
for (const s of summary) console.log(`  ${String(s.variant).padEnd(24)} P=${(s.precision_mean as number).toFixed(4)} R=${(s.recall_mean as number).toFixed(4)} manual=${(s.manual_workload_mean as number).toFixed(3)} wrong=${(s.wrong_auto_lines_mean as number).toFixed(1)}`);
