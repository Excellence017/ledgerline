/**
 * Agent ledger: an agent's debt is what the agent sold minus the money that is confirmed
 * to have reached the company (cash at the cash desk, non-cash through a reconciled bank line).
 *
 *   debt(a) = sum of sales(a) - sum of cash(a) - sum of non-cash payments of a allocated to a bank line
 *
 * Complexity: O(S + P + D) for S sales, P payments and D decisions.
 */
import type { AgentPayment, LineDecision, Sale } from "./types";

export interface AgentBalance {
  agentId: string;
  sales: number;
  confirmed: number;
  debt: number;
}

export function computeBalances(
  agentIds: string[],
  sales: Sale[],
  payments: AgentPayment[],
  decisions: LineDecision[],
): Map<string, AgentBalance> {
  const balances = new Map<string, AgentBalance>();
  for (const id of agentIds) balances.set(id, { agentId: id, sales: 0, confirmed: 0, debt: 0 });
  for (const s of sales) balances.get(s.agentId)!.sales += s.amount;

  const allocated = new Set<string>();
  for (const d of decisions) if (d.status === "AUTO") for (const id of d.paymentIds) allocated.add(id);

  for (const p of payments) {
    if (p.channel === "CASH" || allocated.has(p.id)) balances.get(p.agentId)!.confirmed += p.amount;
  }
  for (const b of balances.values()) b.debt = b.sales - b.confirmed;
  return balances;
}

/** The true debt, from the generator's ground truth (what really happened). */
export function trueBalances(
  agentIds: string[],
  sales: Sale[],
  allPayments: AgentPayment[],
  settled: Set<string>,
): Map<string, AgentBalance> {
  const balances = new Map<string, AgentBalance>();
  for (const id of agentIds) balances.set(id, { agentId: id, sales: 0, confirmed: 0, debt: 0 });
  for (const s of sales) balances.get(s.agentId)!.sales += s.amount;
  for (const p of allPayments) if (settled.has(p.id)) balances.get(p.agentId)!.confirmed += p.amount;
  for (const b of balances.values()) b.debt = b.sales - b.confirmed;
  return balances;
}
