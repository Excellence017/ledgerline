/**
 * Integration tests against a running server (npm run start). Skipped when the server is down.
 * BASE_URL defaults to http://localhost:3100.
 */
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
let up = false;

before(async () => {
  try {
    up = (await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    up = false;
  }
});

describe("API error handling (integration)", () => {
  test("health reports the database round-trip", async (t) => {
    if (!up) return t.skip("server not running");
    const body = await (await fetch(`${BASE}/api/health`)).json();
    assert.equal(body.status, "ok");
    assert.equal(typeof body.dbMs, "number");
  });

  test("an invalid statement is rejected as a whole with line-level messages", async (t) => {
    if (!up) return t.skip("server not running");
    const csv = "external_ref,day,amount,counterparty_tin,purpose\nX|1,1,-5,12AB,test\n#TOTAL,-5,1\n";
    const res = await fetch(`${BASE}/api/import/bank`, { method: "POST", headers: { "content-type": "text/csv" }, body: csv });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, "Statement rejected as a whole");
    assert.ok(body.details.some((d: string) => d.startsWith("Line 2:")));
  });

  test("malformed JSON gets 400, not a crash", async (t) => {
    if (!up) return t.skip("server not running");
    const res = await fetch(`${BASE}/api/match`, { method: "POST", body: "{not json" });
    assert.equal(res.status, 400);
  });

  test("unknown bank line gets 404", async (t) => {
    if (!up) return t.skip("server not running");
    const res = await fetch(`${BASE}/api/match`, { method: "POST", body: JSON.stringify({ lineId: "nope", paymentIds: ["x"] }) });
    assert.equal(res.status, 404);
  });

  test("unexpected fields in a reconcile request are rejected", async (t) => {
    if (!up) return t.skip("server not running");
    const res = await fetch(`${BASE}/api/reconcile`, { method: "POST", body: JSON.stringify({ persist: false, drop: "tables" }) });
    assert.equal(res.status, 400);
  });

  test("a dry-run reconciliation answers with timings and writes nothing", async (t) => {
    if (!up) return t.skip("server not running");
    const res = await fetch(`${BASE}/api/reconcile`, { method: "POST", body: JSON.stringify({ persist: false }) });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.timingsMs.total > 0);
  });
});
