/**
 * Evaluation metrics (Section II-D of the paper).
 *
 * Matching quality is measured on (bank line, payment) pairs:
 *   precision = TP / (TP + FP), recall = TP / (TP + FN), F1 = 2PR / (P + R)
 * where a predicted pair comes from an AUTO decision and a true pair from the ground truth.
 * Automation rate = share of bank lines with a true counterpart that were settled AUTO and correctly.
 * Manual workload = share of all bank lines a person still has to look at (queue + unmatched).
 * Balance accuracy = share of agents whose computed debt is within 1 USD of the true debt.
 */
import { BALANCE_TOLERANCE_USD, UZS_PER_USD } from "./config";
import type { AgentBalance } from "./ledger";
import type { LineDecision } from "./types";

export interface MatchMetrics {
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  automationRate: number;
  manualWorkload: number;
  wrongAutoLines: number;
  queueLines: number;
  unmatchedLines: number;
}

export function matchMetrics(decisions: LineDecision[], truth: Map<string, string[]>): MatchMetrics {
  const truePairs = new Set<string>();
  let linesWithTruth = 0;
  for (const [lineId, ids] of truth) {
    if (ids.length > 0) linesWithTruth++;
    for (const id of ids) truePairs.add(`${lineId}|${id}`);
  }
  let tp = 0;
  let fp = 0;
  let correctAutoLines = 0;
  let wrongAutoLines = 0;
  let queueLines = 0;
  let unmatchedLines = 0;
  const seen = new Set<string>();
  for (const d of decisions) {
    if (d.status === "MANUAL_QUEUE") queueLines++;
    if (d.status === "UNMATCHED") unmatchedLines++;
    if (d.status !== "AUTO") continue;
    let lineCorrect = true;
    for (const id of d.paymentIds) {
      const pair = `${d.bankLineId}|${id}`;
      if (truePairs.has(pair) && !seen.has(pair)) {
        tp++;
        seen.add(pair);
      } else {
        fp++;
        lineCorrect = false;
      }
    }
    const expected = truth.get(d.bankLineId) ?? [];
    if (lineCorrect && expected.length === d.paymentIds.length) correctAutoLines++;
    else wrongAutoLines++;
  }
  const fn = truePairs.size - tp;
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = truePairs.size === 0 ? 1 : tp / truePairs.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    tp,
    fp,
    fn,
    precision,
    recall,
    f1,
    automationRate: linesWithTruth === 0 ? 1 : correctAutoLines / linesWithTruth,
    manualWorkload: decisions.length === 0 ? 0 : (queueLines + unmatchedLines) / decisions.length,
    wrongAutoLines,
    queueLines,
    unmatchedLines,
  };
}

export interface BalanceMetrics {
  agents: number;
  withinTolerance: number;
  share: number;
  meanAbsErrorUsd: number;
  maxAbsErrorUsd: number;
}

export function balanceMetrics(
  computed: Map<string, AgentBalance>,
  truth: Map<string, AgentBalance>,
): BalanceMetrics {
  let within = 0;
  let sumAbs = 0;
  let maxAbs = 0;
  for (const [agentId, t] of truth) {
    const c = computed.get(agentId);
    const errUsd = Math.abs((c?.debt ?? 0) - t.debt) / UZS_PER_USD;
    if (errUsd < BALANCE_TOLERANCE_USD) within++;
    sumAbs += errUsd;
    maxAbs = Math.max(maxAbs, errUsd);
  }
  const n = truth.size;
  return {
    agents: n,
    withinTolerance: within,
    share: n === 0 ? 1 : within / n,
    meanAbsErrorUsd: n === 0 ? 0 : sumAbs / n,
    maxAbsErrorUsd: maxAbs,
  };
}

/** Descriptive statistics used in every results table: mean, SD (n-1), median, IQR, 95% CI. */
export function describe(values: number[]) {
  const n = values.length;
  if (n === 0) return { n: 0, mean: NaN, sd: NaN, median: NaN, q1: NaN, q3: NaN, ci95: NaN };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const sorted = [...values].sort((a, b) => a - b);
  const q = (p: number) => {
    const pos = (n - 1) * p;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  };
  return { n, mean, sd, median: q(0.5), q1: q(0.25), q3: q(0.75), ci95: (1.96 * sd) / Math.sqrt(n) };
}
