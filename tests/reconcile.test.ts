import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { TRANSIT_TIN } from "../src/core/config";
import { generateDataset } from "../src/core/generator";
import { matchMetrics } from "../src/core/metrics";
import { createRuleEngine, createSpreadsheetBaseline, detectChannel, FULL_RULES, toInput } from "../src/core/reconcile";
import type { AgentPayment, BankLine, ReconcileInput } from "../src/core/types";

const pay = (id: string, over: Partial<AgentPayment> = {}): AgentPayment => ({
  id, tripId: "t1", agentId: "a1", clientId: "c1", channel: "TRANSFER", day: 10, amount: 5_000_000, ...over,
});
const line = (id: string, over: Partial<BankLine> = {}): BankLine => ({
  id, externalRef: id, day: 11, amount: 5_000_000, counterpartyTin: "200000001", purpose: "Payment for goods", ...over,
});
const input = (payments: AgentPayment[], lines: BankLine[]): ReconcileInput => ({
  payments,
  lines,
  clientTin: new Map([["c1", "200000001"], ["c2", "200000002"]]),
  agentCode: new Map([["a1", "A01"], ["a2", "A02"]]),
});

describe("rule engine", () => {
  const engine = createRuleEngine();

  test("matches a transfer with exactly one candidate automatically", () => {
    const { decisions } = engine.reconcile(input([pay("p1")], [line("l1")]));
    assert.equal(decisions[0].status, "AUTO");
    assert.deepEqual(decisions[0].paymentIds, ["p1"]);
  });

  test("sends a line to the manual queue when two payments fit equally", () => {
    const payments = [pay("p1"), pay("p2", { clientId: "c1" })];
    const { decisions } = engine.reconcile(input(payments, [line("l1")]));
    assert.equal(decisions[0].status, "MANUAL_QUEUE");
    assert.equal(decisions[0].candidates.length, 2);
  });

  test("uses the TIN to resolve a collision of equal amounts", () => {
    const payments = [pay("p1", { clientId: "c1" }), pay("p2", { clientId: "c2" })];
    const { decisions } = engine.reconcile(input(payments, [line("l1", { counterpartyTin: "200000002" })]));
    assert.equal(decisions[0].status, "AUTO");
    assert.deepEqual(decisions[0].paymentIds, ["p2"]);
  });

  test("uses the agent code in the purpose to resolve a collision", () => {
    const payments = [pay("p1", { agentId: "a1" }), pay("p2", { agentId: "a2" })];
    const lines = [line("l1", { counterpartyTin: null, purpose: "Payment for goods agent A02" })];
    const { decisions } = engine.reconcile(input(payments, lines));
    assert.deepEqual(decisions[0].paymentIds, ["p2"]);
  });

  test("never allocates one payment to two bank lines", () => {
    const lines = [line("l1"), line("l2", { day: 12 })];
    const { decisions } = engine.reconcile(input([pay("p1")], lines));
    assert.equal(decisions.filter((d) => d.status === "AUTO").length, 1);
    assert.equal(decisions[1].status, "UNMATCHED");
  });

  test("respects the booking window: money cannot arrive before the payment", () => {
    const { decisions } = engine.reconcile(input([pay("p1", { day: 10 })], [line("l1", { day: 8 })]));
    assert.equal(decisions[0].status, "UNMATCHED");
  });

  test("nets the QR fee before matching", () => {
    const p = pay("p1", { channel: "QR", amount: 10_000_000 });
    const l = line("l1", { amount: 9_900_000, counterpartyTin: TRANSIT_TIN.qr, purpose: "QR payment" });
    const { decisions } = engine.reconcile(input([p], [l]));
    assert.equal(decisions[0].status, "AUTO");
  });

  test("matches one terminal credit to a whole daily batch of one agent", () => {
    const ps = [
      pay("p1", { channel: "TERMINAL", amount: 3_000_000 }),
      pay("p2", { channel: "TERMINAL", amount: 7_000_000 }),
    ];
    const l = line("l1", { amount: Math.round(10_000_000 * 0.985), counterpartyTin: TRANSIT_TIN.terminal, purpose: "POS settlement terminal T-A01" });
    const { decisions } = engine.reconcile(input(ps, [l]));
    assert.equal(decisions[0].status, "AUTO");
    assert.deepEqual([...decisions[0].paymentIds].sort(), ["p1", "p2"]);
  });

  test("ignores cash: cash is confirmed by the cash desk, not the bank", () => {
    const { decisions } = engine.reconcile(input([pay("p1", { channel: "CASH" })], [line("l1")]));
    assert.equal(decisions[0].status, "UNMATCHED");
  });

  test("detects the channel from the transit TIN", () => {
    assert.equal(detectChannel(line("x", { counterpartyTin: TRANSIT_TIN.qr })), "QR");
    assert.equal(detectChannel(line("x", { counterpartyTin: TRANSIT_TIN.terminal })), "TERMINAL");
    assert.equal(detectChannel(line("x", { counterpartyTin: null })), "TRANSFER");
  });

  test("indexed and linear-scan engines give identical decisions", () => {
    const d = generateDataset({ seed: 3, agents: 10 });
    const a = createRuleEngine(FULL_RULES).reconcile(toInput(d)).decisions;
    const b = createRuleEngine({ ...FULL_RULES, useIndex: false }).reconcile(toInput(d)).decisions;
    assert.deepEqual(a, b);
  });

  test("greedy ablation (no uniqueness rule) never sends lines to the queue", () => {
    const d = generateDataset({ seed: 4, agents: 10 });
    const r = createRuleEngine({ ...FULL_RULES, requireUnique: false }).reconcile(toInput(d));
    assert.equal(r.decisions.filter((x) => x.status === "MANUAL_QUEUE").length, 0);
  });
});

describe("accuracy on the default synthetic workload", () => {
  for (const seed of [1, 2, 3]) {
    test(`seed ${seed}: system precision >= 0.98 and beats both spreadsheet baselines on F1`, () => {
      const d = generateDataset({ seed });
      const sys = matchMetrics(createRuleEngine().reconcile(toInput(d)).decisions, d.truth);
      const b1 = matchMetrics(createSpreadsheetBaseline("amount").reconcile(toInput(d)).decisions, d.truth);
      const b2 = matchMetrics(createSpreadsheetBaseline("date+amount").reconcile(toInput(d)).decisions, d.truth);
      assert.ok(sys.precision >= 0.98, `precision ${sys.precision}`);
      assert.ok(sys.f1 > b1.f1 && sys.f1 > b2.f1);
    });
  }
});

describe("spreadsheet baseline", () => {
  test("VLOOKUP returns the first row even if it was already used", () => {
    const b = createSpreadsheetBaseline("amount");
    const { decisions } = b.reconcile(input([pay("p1"), pay("p2")], [line("l1"), line("l2")]));
    assert.deepEqual(decisions.map((x) => x.paymentIds[0]), ["p1", "p1"]);
  });
});
