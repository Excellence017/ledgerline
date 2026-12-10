/**
 * Synthetic workload generator.
 *
 * Produces a fully synthetic company (no real names, amounts or identifiers) whose
 * statistical shape follows the pilot observations reported in the proposal:
 * round amounts that collide, transit TINs that carry no client information,
 * fee-netted QR payments, terminal payments credited as one daily batch, and
 * a few unrelated or faulty records. Every record knows its ground truth, which
 * is what makes precision/recall measurable.
 */
import { FEES, TRANSIT_TIN } from "./config";
import { createRng, type Rng } from "./rng";
import type {
  Agent,
  AgentPayment,
  BankLine,
  Channel,
  Client,
  Dataset,
  Sale,
  Trip,
} from "./types";

export interface FaultRates {
  /** Agent typed a wrong amount in the report (digit error). */
  amountTypo: number;
  /** Bank booked the money later than the usual window. */
  lateBooking: number;
  /** Transfer line arrives without the payer's TIN. */
  missingTin: number;
  /** Money arrived but the agent never reported the payment. */
  unreported: number;
  /** Agent reported a non-cash payment whose money never arrived. */
  phantom: number;
  /** Share of extra bank credits unrelated to agents (refunds, other income). */
  unrelated: number;
}

export interface GeneratorOptions {
  seed: number;
  agents: number;
  clientsPerAgent: number;
  days: number;
  salesPerTripDay: number;
  faults: FaultRates;
}

export const DEFAULT_FAULTS: FaultRates = {
  amountTypo: 0.01,
  lateBooking: 0.02,
  missingTin: 0.1,
  unreported: 0.01,
  phantom: 0.01,
  unrelated: 0.03,
};

export const DEFAULT_OPTIONS: GeneratorOptions = {
  seed: 1,
  agents: 40,
  clientsPerAgent: 12,
  days: 60,
  salesPerTripDay: 2,
  faults: DEFAULT_FAULTS,
};

const FIRST_NAMES = [
  "Aziz", "Bekzod", "Dilshod", "Farrukh", "Jasur", "Kamol", "Laziz", "Murod",
  "Nodir", "Otabek", "Rustam", "Sardor", "Timur", "Ulugbek", "Zafar", "Akmal",
];
const REGIONS = [
  "Tashkent", "Samarkand", "Bukhara", "Fergana", "Andijan", "Namangan", "Khorezm", "Navoi",
];

const CHANNELS: Channel[] = ["CASH", "TRANSFER", "QR", "TERMINAL"];
const CHANNEL_WEIGHTS = [0.35, 0.3, 0.2, 0.15];

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

/** Round to a multiple of `step`, never below one step. */
function roundTo(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step);
}

/** A plausible human digit error: one digit changed by +-1..3. */
function typo(rng: Rng, amount: number): number {
  const digits = String(amount).length;
  const position = rng.int(3, Math.max(3, digits - 2)); // avoid the trailing zeros and the leading digit
  const delta = rng.pick([-3, -2, -1, 1, 2, 3]) * 10 ** position;
  const result = amount + delta;
  return result > 0 ? result : amount + Math.abs(delta);
}

export function generateDataset(partial: Partial<GeneratorOptions> = {}): Dataset {
  const options: GeneratorOptions = {
    ...DEFAULT_OPTIONS,
    ...partial,
    faults: { ...DEFAULT_FAULTS, ...(partial.faults ?? {}) },
  };
  const rng = createRng(options.seed);
  const f = options.faults;

  const agents: Agent[] = [];
  const clients: Client[] = [];
  const clientsByAgent = new Map<string, Client[]>();
  for (let a = 1; a <= options.agents; a++) {
    const agent: Agent = {
      id: `agent-${pad(a, 3)}`,
      code: `A${pad(a, 2)}`,
      name: `${rng.pick(FIRST_NAMES)} ${String.fromCharCode(65 + rng.int(0, 25))}.`,
      region: rng.pick(REGIONS),
    };
    agents.push(agent);
    const own: Client[] = [];
    for (let c = 1; c <= options.clientsPerAgent; c++) {
      const client: Client = {
        id: `client-${pad(a, 3)}-${pad(c, 2)}`,
        name: `Shop ${agent.region} #${pad(a * 100 + c, 4)}`,
        tin: rng.chance(0.8) ? String(rng.int(200_000_000, 299_999_999)) : null,
      };
      clients.push(client);
      own.push(client);
    }
    clientsByAgent.set(agent.id, own);
  }

  const trips: Trip[] = [];
  const sales: Sale[] = [];
  const payments: AgentPayment[] = [];
  const settled = new Set<string>();
  let saleNo = 0;
  let payNo = 0;

  for (const agent of agents) {
    let day = rng.int(0, 4);
    let tripNo = 0;
    while (day < options.days - 3) {
      const length = rng.int(7, 14);
      const trip: Trip = {
        id: `trip-${agent.code}-${++tripNo}`,
        agentId: agent.id,
        start: day,
        end: Math.min(day + length, options.days - 1),
      };
      trips.push(trip);
      const own = clientsByAgent.get(agent.id)!;
      for (let d = trip.start; d <= trip.end; d++) {
        const count = rng.int(0, options.salesPerTripDay * 2);
        for (let s = 0; s < count; s++) {
          const client = rng.pick(own);
          const units = rng.int(5, 80);
          const amount = roundTo(units * rng.int(1_150_000, 1_350_000), 1_000);
          const sale: Sale = {
            id: `sale-${pad(++saleNo, 6)}`,
            tripId: trip.id,
            agentId: agent.id,
            clientId: client.id,
            day: d,
            amount,
          };
          sales.push(sale);

          // How much of the sale the client pays during the trip, and in how many parts.
          const share = rng.weighted([1, 0.5, 0], [0.75, 0.15, 0.1]);
          if (share === 0) continue;
          const parts = rng.chance(0.3) ? 2 : 1;
          let remaining = Math.round(amount * share);
          for (let p = 0; p < parts && remaining > 0; p++) {
            const channel = rng.weighted(CHANNELS, CHANNEL_WEIGHTS);
            // Clients like round sums: most instalments are rounded to 0.5 M UZS.
            const raw = p === parts - 1 ? remaining : Math.round(remaining / 2);
            const value = rng.chance(0.6) ? roundTo(raw, 500_000) : roundTo(raw, 1_000);
            const amountPaid = Math.min(value, remaining) || remaining;
            remaining -= amountPaid;
            const payDay = Math.min(d + rng.int(0, 2), trip.end);
            payments.push({
              id: `pay-${pad(++payNo, 6)}`,
              tripId: trip.id,
              agentId: agent.id,
              clientId: client.id,
              channel,
              day: payDay,
              amount: amountPaid,
            });
          }
        }
      }
      day = trip.end + rng.int(2, 5);
    }
  }

  // ---- Bank side -------------------------------------------------------------------
  const bankLines: BankLine[] = [];
  const truth = new Map<string, string[]>();
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const agentById = new Map(agents.map((a) => [a.id, a]));
  let lineNo = 0;
  const addLine = (
    day: number,
    amount: number,
    tin: string | null,
    purpose: string,
    settles: string[],
  ) => {
    const id = `bank-${pad(++lineNo, 6)}`;
    bankLines.push({
      id,
      externalRef: `ACC1|${day}|${pad(lineNo, 6)}|${tin ?? "-"}|C|${amount}`,
      day,
      amount,
      counterpartyTin: tin,
      purpose,
    });
    truth.set(id, settles);
  };

  const reported: AgentPayment[] = [];
  const terminalBatches = new Map<string, AgentPayment[]>();

  const trueAmounts = new Map(payments.map((p) => [p.id, p.amount]));
  for (const payment of payments) {
    if (payment.channel === "CASH") {
      // Cash is confirmed by the company cash desk, not by the bank.
      settled.add(payment.id);
      reported.push(payment);
      continue;
    }
    const isPhantom = rng.chance(f.phantom);
    const isUnreported = !isPhantom && rng.chance(f.unreported);
    const late = rng.chance(f.lateBooking) ? rng.int(3, 6) : 0;
    const agent = agentById.get(payment.agentId)!;
    const client = clientById.get(payment.clientId)!;

    if (!isUnreported) {
      const reportedAmount = rng.chance(f.amountTypo) ? typo(rng, payment.amount) : payment.amount;
      reported.push({ ...payment, amount: reportedAmount });
    }
    if (isPhantom) continue; // reported, but no money will ever arrive
    settled.add(payment.id);
    const settles = isUnreported ? [] : [payment.id];

    if (payment.channel === "TRANSFER") {
      const tin = rng.chance(f.missingTin) ? null : client.tin;
      const withCode = rng.chance(0.3);
      addLine(
        payment.day + rng.int(0, 2) + late,
        payment.amount,
        tin,
        `Payment for goods${withCode ? ` agent ${agent.code}` : ""}`,
        settles,
      );
    } else if (payment.channel === "QR") {
      addLine(
        payment.day + rng.int(0, 1) + late,
        Math.round(payment.amount * (1 - FEES.qr)),
        TRANSIT_TIN.qr,
        `QR payment via provider, ref ${rng.int(100000, 999999)}`,
        settles,
      );
    } else {
      // Terminal: unreported payments still enter the batch; truth is filled per batch below.
      const key = `${payment.agentId}|${payment.day}|${late}`;
      const batch = terminalBatches.get(key) ?? [];
      batch.push({ ...payment, id: isUnreported ? `${payment.id}#unreported` : payment.id });
      terminalBatches.set(key, batch);
    }
  }

  for (const [key, batch] of terminalBatches) {
    const [agentId, dayText, lateText] = key.split("|");
    const agent = agentById.get(agentId)!;
    const gross = batch.reduce((sum, p) => sum + p.amount, 0);
    const reportedIds = batch.filter((p) => !p.id.endsWith("#unreported")).map((p) => p.id);
    const hasUnreported = reportedIds.length !== batch.length;
    addLine(
      Number(dayText) + rng.int(1, 2) + Number(lateText),
      Math.round(gross * (1 - FEES.terminal)),
      TRANSIT_TIN.terminal,
      `POS settlement terminal T-${agent.code}`,
      // A batch containing an unreported payment cannot be fully explained by reports.
      hasUnreported ? [] : reportedIds,
    );
  }

  const unrelatedCount = Math.round(bankLines.length * f.unrelated);
  for (let u = 0; u < unrelatedCount; u++) {
    addLine(
      rng.int(0, options.days),
      roundTo(rng.int(1_000_000, 60_000_000), rng.chance(0.6) ? 500_000 : 1_000),
      rng.chance(0.5) ? String(rng.int(200_000_000, 299_999_999)) : null,
      rng.pick(["Refund from supplier", "Interest on balance", "Return of deposit", "Other income"]),
      [],
    );
  }

  bankLines.sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));

  return {
    seed: options.seed,
    agents,
    clients,
    trips,
    sales,
    payments: reported,
    bankLines,
    truth,
    settledPaymentIds: settled,
    trueAmounts,
    allPayments: payments,
  };
}
