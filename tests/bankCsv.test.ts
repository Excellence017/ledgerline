import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBankCsv, splitCsvLine, toBankCsv } from "../src/core/bankCsv";

const rows = [
  { externalRef: "ACC1|1|0001", day: 1, amount: 5_000_000, counterpartyTin: "200000001", purpose: "Payment, for goods" },
  { externalRef: "ACC1|2|0002", day: 2, amount: 2_500_000, counterpartyTin: null, purpose: "QR payment" },
];

test("round trip: what we write we can read back", () => {
  const r = parseBankCsv(toBankCsv(rows));
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, rows);
});

test("quoted fields with commas and quotes are split correctly", () => {
  assert.deepEqual(splitCsvLine('a,"b, ""c""",d'), ["a", 'b, "c"', "d"]);
});

test("rejects the whole file when the footer total is wrong", () => {
  const text = toBankCsv(rows).replace(/#TOTAL,\d+/, "#TOTAL,1");
  const r = parseBankCsv(text);
  assert.equal(r.ok, false);
  assert.equal(r.lines.length, 0);
  assert.match(r.errors[0], /Footer total/);
});

test("rejects a file without a footer", () => {
  const text = toBankCsv(rows).replace(/#TOTAL.*\n/, "");
  assert.match(parseBankCsv(text).errors.join(), /Footer #TOTAL is missing/);
});

test("reports invalid cells with their line numbers", () => {
  const text = toBankCsv(rows).replace("200000001", "12AB").replace(",2,2500000,", ",2,-5,");
  const r = parseBankCsv(text);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.startsWith("Line 2:") && /9 digits/.test(e)));
  assert.ok(r.errors.some((e) => e.startsWith("Line 3:") && /positive/.test(e)));
});

test("rejects duplicate external references inside one file", () => {
  const text = toBankCsv([rows[0], rows[0]]);
  assert.match(parseBankCsv(text).errors.join(), /duplicate external_ref/);
});

test("rejects a wrong header and an empty file", () => {
  assert.equal(parseBankCsv("").ok, false);
  assert.match(parseBankCsv("a,b,c\n1,2,3").errors[0], /Header must be/);
});
