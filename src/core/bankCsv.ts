/**
 * Bank-statement CSV parser with whole-file validation.
 *
 * Format (UTF-8, comma separated, quoted purpose allowed):
 *   external_ref,day,amount,counterparty_tin,purpose
 *   ...
 *   #TOTAL,<sum of amounts>,<number of lines>
 *
 * The file is accepted only if every line is valid AND the footer reproduces the bank's own
 * totals; otherwise it is rejected as a whole with a list of problems (no partial imports).
 */
import { z } from "zod";
import type { BankLine } from "./types";

export const HEADER = ["external_ref", "day", "amount", "counterparty_tin", "purpose"] as const;

const rowSchema = z.object({
  externalRef: z.string().min(3, "external_ref is too short").max(120),
  day: z.coerce.number().int("day must be an integer").min(0).max(400),
  amount: z.coerce.number().int("amount must be whole sum").positive("amount must be positive").max(1e13),
  counterpartyTin: z
    .string()
    .regex(/^(\d{9})?$/, "counterparty_tin must be 9 digits or empty")
    .transform((v) => (v === "" ? null : v)),
  purpose: z.string().max(300, "purpose is longer than 300 characters"),
});

export interface ParseResult {
  ok: boolean;
  lines: Omit<BankLine, "id">[];
  errors: string[];
}

/** Split one CSV record, honouring double quotes. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function parseBankCsv(text: string, maxErrors = 20): ParseResult {
  const errors: string[] = [];
  const raw = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (raw.length === 0) return { ok: false, lines: [], errors: ["File is empty"] };

  const header = splitCsvLine(raw[0]).map((h) => h.trim().toLowerCase());
  if (HEADER.some((h, i) => header[i] !== h)) {
    return { ok: false, lines: [], errors: [`Header must be: ${HEADER.join(",")}`] };
  }

  const lines: Omit<BankLine, "id">[] = [];
  const refs = new Set<string>();
  let footer: { total: number; count: number } | null = null;

  for (let i = 1; i < raw.length; i++) {
    const cells = splitCsvLine(raw[i]);
    if (cells[0] === "#TOTAL") {
      footer = { total: Number(cells[1]), count: Number(cells[2]) };
      continue;
    }
    if (cells.length !== HEADER.length) {
      errors.push(`Line ${i + 1}: expected ${HEADER.length} columns, found ${cells.length}`);
    } else {
      const parsed = rowSchema.safeParse({
        externalRef: cells[0].trim(),
        day: cells[1].trim(),
        amount: cells[2].trim(),
        counterpartyTin: cells[3].trim(),
        purpose: cells[4],
      });
      if (!parsed.success) {
        errors.push(`Line ${i + 1}: ${parsed.error.issues.map((x) => x.message).join("; ")}`);
      } else if (refs.has(parsed.data.externalRef)) {
        errors.push(`Line ${i + 1}: duplicate external_ref ${parsed.data.externalRef}`);
      } else {
        refs.add(parsed.data.externalRef);
        lines.push(parsed.data);
      }
    }
    if (errors.length >= maxErrors) {
      errors.push("Too many errors, stopped checking");
      break;
    }
  }

  if (errors.length === 0) {
    if (!footer) errors.push("Footer #TOTAL is missing: cannot verify the statement against bank totals");
    else {
      const sum = lines.reduce((s, l) => s + l.amount, 0);
      if (sum !== footer.total) errors.push(`Footer total ${footer.total} does not match the sum of lines ${sum}`);
      if (lines.length !== footer.count) errors.push(`Footer count ${footer.count} does not match ${lines.length} lines`);
    }
  }
  return { ok: errors.length === 0, lines: errors.length === 0 ? lines : [], errors };
}

export function toBankCsv(lines: Omit<BankLine, "id">[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const body = lines
    .map((l) => [l.externalRef, l.day, l.amount, l.counterpartyTin ?? "", esc(l.purpose)].join(","))
    .join("\n");
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return `${HEADER.join(",")}\n${body}\n#TOTAL,${total},${lines.length}\n`;
}
