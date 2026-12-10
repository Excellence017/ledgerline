/**
 * Fill the database with a synthetic company and write the matching bank statement and
 * ground truth to data/. Usage:
 *   npx tsx scripts/seed.ts [--seed 1] [--agents 40] [--with-bank] [--scale 1]
 * --with-bank imports the statement immediately (used by the stress test);
 * without it the statement is left in data/ for the live import in the demo.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { toBankCsv } from "../src/core/bankCsv";
import { generateDataset } from "../src/core/generator";
import { prisma } from "../src/lib/db";
import { importBankLines } from "../src/lib/repo";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const seed = Number(arg("seed", "1"));
  const agents = Number(arg("agents", "40"));
  const withBank = process.argv.includes("--with-bank");
  const started = performance.now();
  const d = generateDataset({ seed, agents });

  console.log(`Seeding seed=${seed}: ${d.agents.length} agents, ${d.sales.length} sales, ${d.payments.length} payments, ${d.bankLines.length} bank lines`);
  await prisma.$transaction([
    prisma.auditEvent.deleteMany({}),
    prisma.bankAllocation.deleteMany({}),
    prisma.bankLine.deleteMany({}),
    prisma.agentPayment.deleteMany({}),
    prisma.sale.deleteMany({}),
    prisma.trip.deleteMany({}),
    prisma.client.deleteMany({}),
    prisma.agent.deleteMany({}),
  ]);

  const chunk = <T,>(xs: T[], n = 2000) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
  await prisma.agent.createMany({ data: d.agents });
  await prisma.client.createMany({
    data: d.clients.map((c) => ({ ...c, agentId: `agent-${c.id.split("-")[1]}` })),
  });
  await prisma.trip.createMany({
    data: d.trips.map((t) => ({ id: t.id, agentId: t.agentId, startDay: t.start, endDay: t.end })),
  });
  for (const part of chunk(d.sales)) {
    await prisma.sale.createMany({ data: part.map((s) => ({ ...s, amount: BigInt(s.amount) })) });
  }
  for (const part of chunk(d.payments)) {
    await prisma.agentPayment.createMany({ data: part.map((p) => ({ ...p, amount: BigInt(p.amount) })) });
  }

  const dir = path.join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  const statement = d.bankLines.map(({ id: _id, ...rest }) => rest);
  writeFileSync(path.join(dir, `bank_statement_seed${seed}.csv`), toBankCsv(statement));
  // Ground truth keyed by external_ref, used only for evaluation, never by the engine.
  const truth: Record<string, string[]> = {};
  for (const l of d.bankLines) truth[l.externalRef] = d.truth.get(l.id) ?? [];
  writeFileSync(path.join(dir, `ground_truth_seed${seed}.json`), JSON.stringify({ seed, truth }, null, 0));

  // A deliberately broken file for the error-handling demo.
  const broken = toBankCsv(statement.slice(0, 5))
    .replace(/,(\d{9}),/, ",12AB,")
    .replace(/#TOTAL,(\d+)/, (_m, t) => `#TOTAL,${Number(t) + 1000}`);
  writeFileSync(path.join(dir, "bank_statement_invalid.csv"), broken);

  if (withBank) {
    const r = await importBankLines(statement);
    console.log(`Imported bank statement: ${r.inserted} lines`);
  }
  console.log(`Done in ${((performance.now() - started) / 1000).toFixed(1)} s. Statement: data/bank_statement_seed${seed}.csv`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
