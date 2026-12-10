import assert from "node:assert/strict";
import { test } from "node:test";
import { generateDataset } from "../src/core/generator";
import { describe as stats, matchMetrics } from "../src/core/metrics";

test("the same seed gives the same workload (reproducibility)", () => {
  const a = generateDataset({ seed: 7, agents: 5 });
  const b = generateDataset({ seed: 7, agents: 5 });
  assert.deepEqual(a.bankLines, b.bankLines);
  assert.deepEqual(a.payments, b.payments);
});

test("different seeds give different workloads", () => {
  assert.notDeepEqual(generateDataset({ seed: 1, agents: 5 }).bankLines, generateDataset({ seed: 2, agents: 5 }).bankLines);
});

test("ground truth only refers to reported payments and existing lines", () => {
  const d = generateDataset({ seed: 5, agents: 10 });
  const reported = new Set(d.payments.map((p) => p.id));
  const lines = new Set(d.bankLines.map((l) => l.id));
  for (const [lineId, ids] of d.truth) {
    assert.ok(lines.has(lineId));
    for (const id of ids) assert.ok(reported.has(id), `${id} not reported`);
  }
});

test("the generator contains no real identifiers: all TINs are synthetic 9-digit numbers", () => {
  const d = generateDataset({ seed: 1, agents: 10 });
  for (const c of d.clients) assert.ok(c.tin === null || /^[23]\d{8}$/.test(c.tin));
});

test("metrics: perfect decisions give precision = recall = 1", () => {
  const truth = new Map([["l1", ["p1"]], ["l2", []]]);
  const m = matchMetrics(
    [
      { bankLineId: "l1", status: "AUTO", paymentIds: ["p1"], rule: "", candidates: [] },
      { bankLineId: "l2", status: "UNMATCHED", paymentIds: [], rule: "", candidates: [] },
    ],
    truth,
  );
  assert.equal(m.precision, 1);
  assert.equal(m.recall, 1);
  assert.equal(m.automationRate, 1);
});

test("metrics: a wrong match lowers precision, a missed one lowers recall", () => {
  const truth = new Map([["l1", ["p1"]], ["l2", ["p2"]]]);
  const m = matchMetrics(
    [
      { bankLineId: "l1", status: "AUTO", paymentIds: ["p9"], rule: "", candidates: [] },
      { bankLineId: "l2", status: "UNMATCHED", paymentIds: [], rule: "", candidates: [] },
    ],
    truth,
  );
  assert.equal(m.precision, 0);
  assert.equal(m.recall, 0);
});

test("describe: mean, sample SD and median", () => {
  const s = stats([1, 2, 3, 4]);
  assert.equal(s.mean, 2.5);
  assert.ok(Math.abs(s.sd - 1.2909944) < 1e-6);
  assert.equal(s.median, 2.5);
});
