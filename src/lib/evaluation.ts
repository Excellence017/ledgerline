/**
 * Live evaluation for the demo: compares what is in the database with the generator's ground
 * truth (data/ground_truth_seed<N>.json). Only used for display; the engine never reads it.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { matchMetrics } from "@/core/metrics";
import type { LineDecision } from "@/core/types";
import { prisma } from "./db";

export async function evaluateAgainstTruth(seed = Number(process.env.DEMO_SEED ?? 1)) {
  let truthByRef: Record<string, string[]>;
  try {
    const file = await readFile(path.join(process.cwd(), "data", `ground_truth_seed${seed}.json`), "utf8");
    truthByRef = JSON.parse(file).truth;
  } catch {
    return null;
  }
  const lines = await prisma.bankLine.findMany({
    select: { id: true, externalRef: true, status: true, allocations: { select: { paymentId: true } } },
  });
  if (lines.length === 0) return null;
  const truth = new Map<string, string[]>();
  const decisions: LineDecision[] = [];
  for (const l of lines) {
    truth.set(l.id, truthByRef[l.externalRef] ?? []);
    const auto = l.status === "AUTO" || l.status === "MANUAL";
    decisions.push({
      bankLineId: l.id,
      status: auto ? "AUTO" : l.status === "MANUAL_QUEUE" ? "MANUAL_QUEUE" : "UNMATCHED",
      paymentIds: auto ? l.allocations.map((a) => a.paymentId) : [],
      rule: "",
      candidates: [],
    });
  }
  return matchMetrics(decisions, truth);
}
