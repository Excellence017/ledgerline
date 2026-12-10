/**
 * Domain types shared by the generator, the reconciliation engines,
 * the reporting module and the web layer. Amounts are whole Uzbek sum (UZS).
 */

export type Channel = "CASH" | "TRANSFER" | "QR" | "TERMINAL";

export interface Agent {
  id: string;
  code: string; // short code such as "A07", may appear in bank purposes
  name: string;
  region: string;
}

export interface Client {
  id: string;
  name: string;
  tin: string | null; // taxpayer identification number; null for cash-only shops
}

export interface Trip {
  id: string;
  agentId: string;
  start: number; // day index from the period start
  end: number;
}

export interface Sale {
  id: string;
  tripId: string;
  agentId: string;
  clientId: string;
  day: number;
  amount: number;
}

/** A payment as reported by the agent (the "expected" side of reconciliation). */
export interface AgentPayment {
  id: string;
  tripId: string;
  agentId: string;
  clientId: string;
  channel: Channel;
  day: number;
  amount: number; // gross amount the client paid
}

/** One credit line of an imported bank statement (the "actual" side). */
export interface BankLine {
  id: string;
  externalRef: string;
  day: number;
  amount: number; // amount credited to the company account (net of fees)
  counterpartyTin: string | null;
  purpose: string;
}

export interface Dataset {
  seed: number;
  agents: Agent[];
  clients: Client[];
  trips: Trip[];
  sales: Sale[];
  payments: AgentPayment[];
  bankLines: BankLine[];
  /** Ground truth: bank line id -> ids of the payments it settles (empty = unrelated line). */
  truth: Map<string, string[]>;
  /** Ground truth: payments whose money really reached the company. */
  settledPaymentIds: Set<string>;
  /** Ground truth: the amount each payment really had (reports may contain typos). */
  trueAmounts: Map<string, number>;
  /** Ground truth: every payment that happened, with its true amount, reported or not. */
  allPayments: AgentPayment[];
}

export type LineStatus = "AUTO" | "MANUAL_QUEUE" | "UNMATCHED";

export interface LineDecision {
  bankLineId: string;
  status: LineStatus;
  paymentIds: string[]; // allocated payments (AUTO only)
  rule: string; // which rule produced the decision, for the audit trail
  candidates: string[][]; // candidate allocations shown to a person (MANUAL_QUEUE)
}

export interface ReconcileResult {
  decisions: LineDecision[];
}

/** Everything a reconciliation engine may look at. Ground truth is deliberately absent. */
export interface ReconcileInput {
  payments: AgentPayment[];
  lines: BankLine[];
  clientTin: Map<string, string | null>;
  agentCode: Map<string, string>;
}

export interface Reconciler {
  name: string;
  reconcile(input: ReconcileInput): ReconcileResult;
}
