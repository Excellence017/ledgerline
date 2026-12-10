/**
 * Diagnostic experiment 1 (fault injection / sensitivity sweep): one fault type at a time is
 * raised from 0% to 30% while all other faults are off. 10 seeds per level.
 */
import { type FaultRates, generateDataset } from "../src/core/generator";
import { matchMetrics } from "../src/core/metrics";
import { createRuleEngine, createSpreadsheetBaseline, toInput } from "../src/core/reconcile";
import { environment, summarise, writeCsv } from "./common";

const RUNS = Number(process.env.RUNS ?? 10);
const LEVELS = [0, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3];
const ZERO: FaultRates = { amountTypo: 0, lateBooking: 0, missingTin: 0, unreported: 0, phantom: 0, unrelated: 0 };
const TYPES = Object.keys(ZERO) as (keyof FaultRates)[];
const engines = [createRuleEngine(), createSpreadsheetBaseline("amount")];
const rows: Record<string, unknown>[] = [];

environment();
console.log(`Fault injection: ${TYPES.length} fault types x ${LEVELS.length} levels x ${RUNS} seeds`);
for (const fault of TYPES) {
  for (const level of LEVELS) {
    for (let seed = 1; seed <= RUNS; seed++) {
      const d = generateDataset({ seed: 500 + seed, faults: { ...ZERO, [fault]: level } });
      for (const engine of engines) {
        const m = matchMetrics(engine.reconcile(toInput(d)).decisions, d.truth);
        rows.push({ fault, level, seed, engine: engine.name, precision: m.precision, recall: m.recall, f1: m.f1, automation_rate: m.automationRate, manual_workload: m.manualWorkload, wrong_auto_lines: m.wrongAutoLines });
      }
    }
  }
  console.log(`  ${fault} done`);
}
writeCsv("fault_injection_runs.csv", rows);
writeCsv("fault_injection_summary.csv", summarise(rows, ["fault", "level", "engine"], ["precision", "recall", "f1", "automation_rate", "manual_workload", "wrong_auto_lines"]));
