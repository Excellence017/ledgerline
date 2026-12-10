import assert from "node:assert/strict";
import { test } from "node:test";
import { generateDataset } from "../src/core/generator";
import { computeBalances, trueBalances } from "../src/core/ledger";
import { balanceMetrics } from "../src/core/metrics";
import type { AgentPayment, LineDecision, Sale } from "../src/core/types";

const sale = (agentId: string, amount: number): Sale => ({ id: `s${amount}`, tripId: "t", agentId, clientId: "c", day: 0, amount });
const pay = (id: string, agentId: string, channel: AgentPayment["channel"], amount: number): AgentPayment => ({
  id, tripId: "t", agentId, clientId: "c", channel, day: 0, amount,
});

test("debt = sales - cash - allocated non-cash payments", () => {
  const sales = [sale("a1", 100), sale("a1", 50)];
  const payments = [pay("p1", "a1", "CASH", 30), pay("p2", "a1", "TRANSFER", 40), pay("p3", "a1", "QR", 20)];
  const decisions: LineDecision[] = [{ bankLineId: "l1", status: "AUTO", paymentIds: ["p2"], rule: "", candidates: [] }];
  const b = computeBalances(["a1"], sales, payments, decisions).get("a1")!;
  assert.equal(b.sales, 150);
  assert.equal(b.confirmed, 70);
  assert.equal(b.debt, 80); // the QR payment is not confirmed yet
});

test("queued lines do not confirm payments", () => {
  const decisions: LineDecision[] = [{ bankLineId: "l1", status: "MANUAL_QUEUE", paymentIds: [], rule: "", candidates: [["p2"]] }];
  const b = computeBalances(["a1"], [sale("a1", 100)], [pay("p2", "a1", "TRANSFER", 40)], decisions).get("a1")!;
  assert.equal(b.debt, 100);
});

test("agents with no activity have zero debt", () => {
  const b = computeBalances(["a1", "a2"], [sale("a1", 10)], [], []);
  assert.equal(b.get("a2")!.debt, 0);
});

test("with a perfect reconciliation the computed debt equals the true debt when there are no faults", () => {
  const d = generateDataset({
    seed: 9,
    agents: 8,
    faults: { amountTypo: 0, lateBooking: 0, missingTin: 0, unreported: 0, phantom: 0, unrelated: 0 },
  });
  const perfect: LineDecision[] = [...d.truth].map(([bankLineId, ids]) => ({
    bankLineId, status: ids.length ? "AUTO" : "UNMATCHED", paymentIds: ids, rule: "truth", candidates: [],
  }));
  const ids = d.agents.map((a) => a.id);
  const m = balanceMetrics(computeBalances(ids, d.sales, d.payments, perfect), trueBalances(ids, d.sales, d.allPayments, d.settledPaymentIds));
  assert.equal(m.share, 1);
  assert.equal(m.maxAbsErrorUsd, 0);
});
