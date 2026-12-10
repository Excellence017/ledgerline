/**
 * Data-access layer: the only module that talks to PostgreSQL. The web layer calls these
 * functions; the core algorithms (src/core) never see the database.
 */
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { createRuleEngine } from "@/core/reconcile";
import type { AgentPayment, BankLine, LineDecision } from "@/core/types";
import { prisma } from "./db";

const engine = createRuleEngine();

/** Load what the reconciliation engine needs. Only unreconciled lines and free payments. */
export async function loadReconcileInput(onlyOpen = true) {
  const [payments, lines, clients, agents, allocated] = await Promise.all([
    prisma.agentPayment.findMany({ where: { channel: { not: "CASH" } }, orderBy: { id: "asc" } }),
    prisma.bankLine.findMany({
      where: onlyOpen ? { status: { in: ["NEW", "UNMATCHED", "MANUAL_QUEUE"] } } : {},
      orderBy: [{ day: "asc" }, { id: "asc" }],
    }),
    prisma.client.findMany({ select: { id: true, tin: true } }),
    prisma.agent.findMany({ select: { id: true, code: true } }),
    prisma.bankAllocation.findMany({ select: { paymentId: true } }),
  ]);
  const taken = new Set(allocated.map((a) => a.paymentId));
  const freePayments: AgentPayment[] = payments
    .filter((p) => !taken.has(p.id))
    .map((p) => ({ ...p, amount: Number(p.amount) }));
  const bankLines: BankLine[] = lines.map((l) => ({
    id: l.id,
    externalRef: l.externalRef,
    day: l.day,
    amount: Number(l.amount),
    counterpartyTin: l.counterpartyTin,
    purpose: l.purpose,
  }));
  return {
    payments: freePayments,
    lines: bankLines,
    clientTin: new Map(clients.map((c) => [c.id, c.tin])),
    agentCode: new Map(agents.map((a) => [a.id, a.code])),
  };
}

/** Run the engine; with `persist` the decisions are written in one transaction. */
export async function runReconciliation(persist: boolean) {
  const t0 = performance.now();
  const input = await loadReconcileInput(true);
  const t1 = performance.now();
  const { decisions } = engine.reconcile(input);
  const t2 = performance.now();
  if (persist) await persistDecisions(decisions);
  const t3 = performance.now();
  const count = (s: LineDecision["status"]) => decisions.filter((d) => d.status === s).length;
  return {
    lines: decisions.length,
    auto: count("AUTO"),
    queue: count("MANUAL_QUEUE"),
    unmatched: count("UNMATCHED"),
    timingsMs: { load: t1 - t0, match: t2 - t1, write: t3 - t2, total: t3 - t0 },
  };
}

async function persistDecisions(decisions: LineDecision[]) {
  const auto = decisions.filter((d) => d.status === "AUTO");
  await prisma.$transaction(
    async (tx) => {
      // Lines with the same (status, rule) are updated in one statement; queued lines carry
      // their own candidate lists, so they are written one by one (they are few).
      const groups = new Map<string, string[]>();
      for (const d of decisions) {
        if (d.status === "MANUAL_QUEUE") continue;
        const key = `${d.status}\u0000${d.rule}`;
        const ids = groups.get(key) ?? [];
        ids.push(d.bankLineId);
        groups.set(key, ids);
      }
      for (const [key, ids] of groups) {
        const [status, rule] = key.split("\u0000");
        await tx.bankLine.updateMany({ where: { id: { in: ids } }, data: { status, rule, candidates: Prisma.DbNull } });
      }
      for (const d of decisions.filter((x) => x.status === "MANUAL_QUEUE")) {
        await tx.bankLine.update({
          where: { id: d.bankLineId },
          data: { status: d.status, rule: d.rule, candidates: d.candidates as Prisma.InputJsonValue },
        });
      }
      await tx.bankAllocation.createMany({
        data: auto.flatMap((d) => d.paymentIds.map((paymentId) => ({ lineId: d.bankLineId, paymentId, status: "AUTO" as const }))),
      });
      await tx.auditEvent.create({
        data: {
          action: "reconcile",
          detail: { lines: decisions.length, auto: auto.length },
        },
      });
    },
    { timeout: 60_000 },
  );
}

/** A person resolves a queued or unmatched line by choosing the payments it settles. */
export async function manualMatch(lineId: string, paymentIds: string[]) {
  return prisma.$transaction(async (tx) => {
    const line = await tx.bankLine.findUnique({ where: { id: lineId } });
    if (!line) throw new Error(`Bank line ${lineId} not found`);
    if (line.status === "AUTO" || line.status === "MANUAL") throw new Error("Line is already reconciled");
    const payments = await tx.agentPayment.findMany({ where: { id: { in: paymentIds } } });
    if (payments.length !== paymentIds.length) throw new Error("Unknown payment id");
    await tx.bankAllocation.createMany({
      data: paymentIds.map((paymentId) => ({ lineId, paymentId, status: "MANUAL" as const })),
    });
    await tx.bankLine.update({ where: { id: lineId }, data: { status: "MANUAL", rule: "manual", candidates: Prisma.DbNull } });
    await tx.auditEvent.create({ data: { action: "manual-match", detail: { lineId, paymentIds } } });
    return { lineId, paymentIds };
  });
}

/** Agent balances computed in SQL (one aggregation per table, joined by agent). */
export async function agentBalances() {
  const rows = await prisma.$queryRaw<
    { id: string; code: string; name: string; region: string; sales: bigint; confirmed: bigint; reported: bigint }[]
  >`
    SELECT a.id, a.code, a.name, a.region,
           COALESCE(s.total, 0)::bigint AS sales,
           COALESCE(c.total, 0)::bigint AS confirmed,
           COALESCE(r.total, 0)::bigint AS reported
    FROM "Agent" a
    LEFT JOIN (SELECT "agentId", SUM(amount) total FROM "Sale" GROUP BY "agentId") s ON s."agentId" = a.id
    LEFT JOIN (
      SELECT p."agentId", SUM(p.amount) total
      FROM "AgentPayment" p
      WHERE p.channel = 'CASH' OR EXISTS (SELECT 1 FROM "BankAllocation" b WHERE b."paymentId" = p.id)
      GROUP BY p."agentId"
    ) c ON c."agentId" = a.id
    LEFT JOIN (SELECT "agentId", SUM(amount) total FROM "AgentPayment" GROUP BY "agentId") r ON r."agentId" = a.id
    ORDER BY a.code`;
  return rows.map((r) => ({
    ...r,
    sales: Number(r.sales),
    confirmed: Number(r.confirmed),
    reported: Number(r.reported),
    debt: Number(r.sales) - Number(r.confirmed),
    unconfirmed: Number(r.reported) - Number(r.confirmed),
  }));
}

export async function dashboardStats() {
  const [byStatus, agents, payments, lines] = await Promise.all([
    prisma.bankLine.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.agent.count(),
    prisma.agentPayment.count(),
    prisma.bankLine.count(),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
  return { agents, payments, lines, status };
}

export async function importBankLines(lines: Omit<BankLine, "id">[]) {
  const data = lines.map((l) => ({
    id: `bank-${createHash("sha1").update(l.externalRef).digest("hex").slice(0, 16)}`,
    externalRef: l.externalRef,
    day: l.day,
    amount: BigInt(l.amount),
    counterpartyTin: l.counterpartyTin,
    purpose: l.purpose,
  }));
  const result = await prisma.bankLine.createMany({ data, skipDuplicates: true });
  await prisma.auditEvent.create({ data: { action: "import-bank", detail: { received: lines.length, inserted: result.count } } });
  return { received: lines.length, inserted: result.count, duplicates: lines.length - result.count };
}

export async function resetReconciliation() {
  await prisma.$transaction([
    prisma.bankAllocation.deleteMany({}),
    prisma.bankLine.updateMany({ data: { status: "NEW", rule: null, candidates: Prisma.DbNull } }),
    prisma.auditEvent.create({ data: { action: "reset-reconciliation", detail: {} } }),
  ]);
}

export async function dbHealth() {
  const t = performance.now();
  await prisma.$queryRaw`SELECT 1`;
  return performance.now() - t;
}
