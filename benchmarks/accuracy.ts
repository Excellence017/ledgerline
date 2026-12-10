/**
 * RQ1 + RQ2: matching accuracy, manual workload, balance correctness and latency of the system
 * against two spreadsheet baselines. 30 independent synthetic months (seeds 1..30).
 */
import { generateDataset } from "../src/core/generator";
import { computeBalances, trueBalances } from "../src/core/ledger";
import { balanceMetrics, matchMetrics } from "../src/core/metrics";
import { createRuleEngine, createSpreadsheetBaseline, toInput } from "../src/core/reconcile";
import { environment, gc, heapMb, summarise, writeCsv } from "./common";

const SEEDS = Number(process.env.RUNS ?? 30);
const engines = [createRuleEngine(), createSpreadsheetBaseline("amount"), createSpreadsheetBaseline("date+amount")];
const rows: Record<string, unknown>[] = [];

environment();
console.log(`Accuracy benchmark: ${SEEDS} seeds x ${engines.length} engines`);
for (let seed = 1; seed <= SEEDS; seed++) {
  const d = generateDataset({ seed });
  const input = toInput(d);
  const ids = d.agents.map((a) => a.id);
  const truthBalances = trueBalances(ids, d.sales, d.allPayments, d.settledPaymentIds);
  for (const engine of engines) {
    engine.reconcile(input); // warm-up (JIT)
    gc();
    const h0 = heapMb();
    const t0 = performance.now();
    const { decisions } = engine.reconcile(input);
    const latencyMs = performance.now() - t0;
    const heapDeltaMb = heapMb() - h0;
    const m = matchMetrics(decisions, d.truth);
    const b = balanceMetrics(computeBalances(ids, d.sales, d.payments, decisions), truthBalances);
    rows.push({
      seed,
      engine: engine.name,
      bank_lines: d.bankLines.length,
      payments: d.payments.length,
      precision: m.precision,
      recall: m.recall,
      f1: m.f1,
      automation_rate: m.automationRate,
      manual_workload: m.manualWorkload,
      wrong_auto_lines: m.wrongAutoLines,
      queue_lines: m.queueLines,
      unmatched_lines: m.unmatchedLines,
      balance_share_within_1usd: b.share,
      balance_mae_usd: b.meanAbsErrorUsd,
      balance_max_err_usd: b.maxAbsErrorUsd,
      latency_ms: latencyMs,
      heap_delta_mb: heapDeltaMb,
    });
  }
}
writeCsv("accuracy_runs.csv", rows);
const metrics = ["precision", "recall", "f1", "automation_rate", "manual_workload", "wrong_auto_lines", "queue_lines", "unmatched_lines", "balance_share_within_1usd", "balance_mae_usd", "latency_ms", "heap_delta_mb", "bank_lines"];
const summary = summarise(rows, ["engine"], metrics);
writeCsv("accuracy_summary.csv", summary);
for (const s of summary) {
  console.log(
    `  ${String(s.engine).padEnd(20)} P=${(s.precision_mean as number).toFixed(4)}±${(s.precision_sd as number).toFixed(4)} R=${(s.recall_mean as number).toFixed(4)}±${(s.recall_sd as number).toFixed(4)} auto=${(s.automation_rate_mean as number).toFixed(3)} manual=${(s.manual_workload_mean as number).toFixed(3)} balMAE=$${(s.balance_mae_usd_mean as number).toFixed(0)} t=${(s.latency_ms_mean as number).toFixed(2)}ms`,
  );
}
