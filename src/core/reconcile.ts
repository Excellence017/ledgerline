/**
 * Rule-based reconciliation engine (Algorithm 1 in the paper).
 *
 * For every bank credit, in booking order:
 *   1. detect the channel from the counterparty TIN (QR provider, acquirer, or a direct transfer);
 *   2. block: fetch candidate reported payments through a hash index on the expected
 *      credited amount (gross for transfers, net of the fee for QR, net of the fee for a
 *      whole daily terminal batch);
 *   3. filter by the channel's booking window, by TIN and by an agent code found in the purpose;
 *   4. allocate automatically only if exactly one candidate survives; otherwise put the line
 *      in the manual queue with its candidates, or mark it unmatched if none survived.
 *
 * Every rule can be switched off (RuleOptions) for the ablation study, and the hash index can
 * be replaced by a linear scan to measure what blocking buys.
 *
 * Complexity with the index: O(P + L * k) time, O(P) space, where P = payments, L = bank lines
 * and k = candidates per index bucket (small in practice). Without the index: O(P * L).
 */
import { FEES, TRANSIT_TIN, WINDOWS } from "./config";
import type {
  AgentPayment,
  BankLine,
  LineDecision,
  ReconcileInput,
  ReconcileResult,
  Reconciler,
} from "./types";

export interface RuleOptions {
  useTin: boolean;
  useAgentCode: boolean;
  useFeeModel: boolean;
  useBatching: boolean;
  useWindows: boolean;
  requireUnique: boolean;
  useIndex: boolean;
}

export const FULL_RULES: RuleOptions = {
  useTin: true,
  useAgentCode: true,
  useFeeModel: true,
  useBatching: true,
  useWindows: true,
  requireUnique: true,
  useIndex: true,
};

/** A set of payments that may explain one bank line (one payment, or one terminal batch). */
interface Candidate {
  key: string;
  payments: AgentPayment[];
  agentId: string;
  day: number;
  expected: number; // amount the bank should credit
  channel: "TRANSFER" | "QR" | "TERMINAL";
}

const AGENT_CODE = /\bagent\s+(A\d{2,3})\b/i;
const TERMINAL_CODE = /\bT-(A\d{2,3})\b/;

type LineChannel = Candidate["channel"];

export function detectChannel(line: BankLine): LineChannel {
  if (line.counterpartyTin === TRANSIT_TIN.qr) return "QR";
  if (line.counterpartyTin === TRANSIT_TIN.terminal) return "TERMINAL";
  return "TRANSFER";
}

function windowFor(channel: LineChannel) {
  if (channel === "QR") return WINDOWS.qr;
  if (channel === "TERMINAL") return WINDOWS.terminal;
  return WINDOWS.transfer;
}

/** Build all candidates once: single payments for transfers/QR, daily batches for terminals. */
export function buildCandidates(payments: AgentPayment[], rules: RuleOptions): Candidate[] {
  const result: Candidate[] = [];
  const batches = new Map<string, AgentPayment[]>();
  for (const p of payments) {
    if (p.channel === "CASH") continue;
    if (p.channel === "TERMINAL" && rules.useBatching) {
      const key = `${p.agentId}|${p.day}`;
      const list = batches.get(key) ?? [];
      list.push(p);
      batches.set(key, list);
      continue;
    }
    const fee = p.channel === "QR" ? FEES.qr : p.channel === "TERMINAL" ? FEES.terminal : 0;
    result.push({
      key: p.id,
      payments: [p],
      agentId: p.agentId,
      day: p.day,
      expected: rules.useFeeModel ? Math.round(p.amount * (1 - fee)) : p.amount,
      channel: p.channel,
    });
  }
  for (const [key, list] of batches) {
    const gross = list.reduce((s, p) => s + p.amount, 0);
    result.push({
      key: `batch|${key}`,
      payments: list,
      agentId: list[0].agentId,
      day: list[0].day,
      expected: rules.useFeeModel ? Math.round(gross * (1 - FEES.terminal)) : gross,
      channel: "TERMINAL",
    });
  }
  return result;
}

/** Fee rounding can move the credited amount by a few sum; allow that much and no more. */
function tolerance(c: Candidate): number {
  return c.channel === "TRANSFER" ? 0 : c.payments.length + 1;
}

export function createRuleEngine(rules: RuleOptions = FULL_RULES, name = "system"): Reconciler {
  return {
    name,
    reconcile({ payments, lines, clientTin, agentCode }: ReconcileInput): ReconcileResult {
      const candidates = buildCandidates(payments, rules);
      const codeToAgent = new Map<string, string>();
      for (const [agentId, code] of agentCode) codeToAgent.set(code.toUpperCase(), agentId);

      // Blocking index: expected amount -> candidates. Tolerance is handled by probing neighbours.
      const index = new Map<number, Candidate[]>();
      if (rules.useIndex) {
        for (const c of candidates) {
          const bucket = index.get(c.expected) ?? [];
          bucket.push(c);
          index.set(c.expected, bucket);
        }
      }
      const used = new Set<string>(); // payment ids already allocated
      const decisions: LineDecision[] = [];

      const probe = (amount: number): Candidate[] => {
        if (!rules.useIndex) {
          return candidates.filter((c) => Math.abs(c.expected - amount) <= tolerance(c));
        }
        const found: Candidate[] = [];
        for (let delta = -6; delta <= 6; delta++) {
          const bucket = index.get(amount + delta);
          if (!bucket) continue;
          for (const c of bucket) if (Math.abs(delta) <= tolerance(c)) found.push(c);
        }
        return found;
      };

      for (const line of lines) {
        const channel = detectChannel(line);
        const window = windowFor(channel);
        const purposeAgent = rules.useAgentCode
          ? (line.purpose.match(AGENT_CODE)?.[1] ?? line.purpose.match(TERMINAL_CODE)?.[1])
          : undefined;
        const agentFilter = purposeAgent ? codeToAgent.get(purposeAgent.toUpperCase()) : undefined;

        let found = probe(line.amount).filter(
          (c) => c.channel === channel && c.payments.every((p) => !used.has(p.id)),
        );
        if (rules.useWindows) {
          found = found.filter(
            (c) => line.day - c.day >= -window.before && line.day - c.day <= window.after,
          );
        }
        if (agentFilter) found = found.filter((c) => c.agentId === agentFilter);
        if (rules.useTin && channel === "TRANSFER" && line.counterpartyTin) {
          found = found.filter(
            (c) => clientTin.get(c.payments[0].clientId) === line.counterpartyTin,
          );
        }

        if (found.length === 0) {
          decisions.push({ bankLineId: line.id, status: "UNMATCHED", paymentIds: [], rule: `${channel}:none`, candidates: [] });
          continue;
        }
        if (found.length > 1 && rules.requireUnique) {
          decisions.push({
            bankLineId: line.id,
            status: "MANUAL_QUEUE",
            paymentIds: [],
            rule: `${channel}:ambiguous(${found.length})`,
            candidates: found.slice(0, 10).map((c) => c.payments.map((p) => p.id)),
          });
          continue;
        }
        // Unique candidate, or (ablation) greedy choice of the closest booking day.
        const chosen = found.reduce((best, c) =>
          Math.abs(line.day - c.day) < Math.abs(line.day - best.day) ? c : best,
        );
        for (const p of chosen.payments) used.add(p.id);
        decisions.push({
          bankLineId: line.id,
          status: "AUTO",
          paymentIds: chosen.payments.map((p) => p.id),
          rule: `${channel}:${found.length === 1 ? "unique" : "greedy"}${agentFilter ? "+agent" : ""}`,
          candidates: [],
        });
      }
      return { decisions };
    },
  };
}

/**
 * Baseline: the spreadsheet practice the system replaces. The finance workbook looks a bank
 * line up with VLOOKUP on the amount (or on "date|amount") in the list of reported payments; VLOOKUP
 * returns the first row with that key, it does not know which rows were already used, and it
 * cannot see fees or terminal batches. Everything it does not find is matched by hand.
 */
export type BaselineKey = "amount" | "date+amount";

export function createSpreadsheetBaseline(keyKind: BaselineKey = "amount"): Reconciler {
  const keyOf = (day: number, amount: number) =>
    keyKind === "amount" ? String(amount) : `${day}|${amount}`;
  return {
    name: keyKind === "amount" ? "vlookup-amount" : "vlookup-date-amount",
    reconcile({ payments, lines }: ReconcileInput): ReconcileResult {
      const table = new Map<string, AgentPayment>();
      for (const p of payments) {
        if (p.channel === "CASH") continue;
        const key = keyOf(p.day, p.amount);
        if (!table.has(key)) table.set(key, p); // VLOOKUP returns the first match
      }
      const decisions: LineDecision[] = lines.map((line) => {
        const hit = table.get(keyOf(line.day, line.amount));
        return hit
          ? { bankLineId: line.id, status: "AUTO", paymentIds: [hit.id], rule: "vlookup", candidates: [] }
          : { bankLineId: line.id, status: "UNMATCHED", paymentIds: [], rule: "vlookup:#N/A", candidates: [] };
      });
      return { decisions };
    },
  };
}

/** Convenience: the input an engine needs, built from a dataset-like object. */
export function toInput(data: {
  payments: AgentPayment[];
  bankLines: BankLine[];
  clients: { id: string; tin: string | null }[];
  agents: { id: string; code: string }[];
}): ReconcileInput {
  return {
    payments: data.payments,
    lines: data.bankLines,
    clientTin: new Map(data.clients.map((c) => [c.id, c.tin])),
    agentCode: new Map(data.agents.map((a) => [a.id, a.code])),
  };
}
