# Ledgerline Demo: automated payment reconciliation for a wholesale business with field sales agents

SRC final project, Team Ledgerline: Member 1, Member 2, Member 3 (names and IDs in the course submission).

> **Public, anonymised version.** Team names, IDs, affiliation and the brand name of the original business are removed here; the submitted paper and slides carry the full author information. Code, data, results and history are otherwise identical.

> **Synthetic data only.** This repository is a reduced demonstration version (MVP) of the Ledgerline system.
> It contains no real company data: every agent, client, amount and identifier is produced by a seeded generator (`src/core/generator.ts`).

## Problem

A wholesale business sends sales agents on trips. Clients pay the agents in cash, by bank transfer, by QR code and by card terminal. Before the system existed, the finance team matched each bank credit to the agents' reports by hand in a spreadsheet: amounts repeat, QR and terminal credits carry the provider's TIN instead of the client's, fees change the credited amount, and one terminal credit covers a whole day of card payments. A wrong match moves money into the wrong agent's debt.

The MVP solves the core of that problem:

1. **Import** a bank statement as CSV, with whole-file validation (every line valid and the footer total reproduced, otherwise the file is rejected).
2. **Reconcile** every credit with the payments the agents reported, using channel-specific rules. A credit is matched automatically only if exactly one candidate fits; ambiguous credits go to a **manual queue**.
3. **Report** each agent's debt (sales minus confirmed money) from raw records in one SQL aggregation.
4. **Measure** the system against the spreadsheet practice with an automated harness and server telemetry.

## Research questions

| RQ | Question | Metric | Experiment | Baseline |
|----|----------|--------|------------|----------|
| RQ1 | How accurately and with how much manual work does rule-based reconciliation attribute bank credits? | precision, recall, F1, automation rate, manual workload | `benchmarks/accuracy.ts`, 30 seeds | spreadsheet VLOOKUP on amount, and on date+amount |
| RQ2 | How correct are the agent balances that follow from the reconciliation? | share of agents within 1 USD, mean absolute error (USD) | `benchmarks/accuracy.ts` | balances from the baseline matches |
| RQ3 | Does the system stay fast and stable as data and load grow? | latency, throughput, memory, failure rate, breaking point | `benchmarks/scaling.ts`, `benchmarks/stress.ts` | linear-scan engine; VLOOKUP |

Diagnostic experiments: fault injection sweep (`benchmarks/fault_injection.ts`) and rule ablation (`benchmarks/ablation.ts`).

## Architecture

```
Browser (Next.js pages)  ──>  API route handlers (src/app/api)  ──>  data-access layer (src/lib/repo.ts)  ──>  PostgreSQL 17
                                   │  withTelemetry: timing, status, memory -> ring buffer + results/telemetry/*.csv
                                   └─> core (src/core): bank CSV parser · reconciliation engine · ledger · metrics
```

* `src/core/` pure TypeScript, no I/O: `reconcile.ts` (engine and baselines), `ledger.ts` (balances), `bankCsv.ts` (parser), `metrics.ts`, `generator.ts`.
* `src/lib/` server side: `repo.ts` (all SQL/Prisma), `api.ts` (error classification and telemetry wrapper), `telemetry.ts`.
* `src/app/` user interface and API.
* `prisma/schema.prisma` the database schema (3NF; money as `BIGINT` whole sum). Diagram and data dictionary: `docs/schema.md`.

## Prerequisites

* Node.js 22 LTS (tested with v22.23)
* PostgreSQL 17 running locally (any database name; the user needs `CREATE DATABASE` rights)
* Python 3.10+ with `matplotlib` (only for the plots: `pip install matplotlib`)

## Installation

```sh
git clone <repository-url> ledgerline-demo
cd ledgerline-demo
npm ci
cp .env.example .env          # then put your PostgreSQL password into DATABASE_URL
npx prisma migrate deploy     # creates the tables in the database named in .env
npx prisma generate
npm run db:seed               # synthetic company, seed 1 (40 agents, ~4,500 payments)
```

`npm run db:seed` writes the matching bank statement to `data/bank_statement_seed1.csv` (it is not loaded into the database, so that you can import it in the demo). Use `npx tsx scripts/seed.ts --seed 1 --with-bank` to load it immediately.

## Running

```sh
npm run build
npm run start                 # http://localhost:3100
```

Demo path: **Bank statement** → import `data/bank_statement_invalid.csv` (rejected, with line numbers) → import `data/bank_statement_seed1.csv` → **Run reconciliation** → **Dashboard** (accuracy against ground truth) → **Manual queue** (choose a candidate) → **Agents & balances** → **Live telemetry** while `npm run bench:stress` runs.

## Tests

```sh
npm test                      # unit tests (core) + API integration tests (skipped if the server is not running)
npm run test:coverage         # the same with a coverage report
npm run typecheck
```

## Benchmarks and telemetry (one command)

```sh
npm run start                 # in a second terminal, for the stress test
npm run bench:all             # tests, accuracy, ablation, fault injection, scaling, stress, plots
```

Individual parts: `npm run bench:accuracy | bench:ablation | bench:faults | bench:scaling | bench:stress | plots`.
Workloads are fixed by their seeds; the number of runs can be changed with `RUNS=...` (stress: `REPS=...`).

Outputs (raw data used in the paper):

| File | Content |
|------|---------|
| `results/accuracy_runs.csv` | one row per seed and engine (30 seeds × 3 engines) |
| `results/ablation_runs.csv` | one row per seed and rule variant |
| `results/fault_injection_runs.csv` | one row per fault type, level, seed and engine |
| `results/scaling_runs.csv` | latency, throughput and heap per size, run and engine |
| `results/stress_runs.csv` | one row per ramp step and repetition (autocannon) |
| `results/telemetry/server-<date>.csv` | every API request the server handled: time, route, status, latency, RSS, heap |
| `results/environment.json` | hardware and software of the test machine |
| `results/*_summary.csv` | mean, SD, 95% CI and median per group |
| `paper/figures/*.pdf`, `paper/generated/*.tex` | figures and tables generated from the CSVs |

## Deployment

The MVP runs as a single Node.js process (`next start`) next to a local PostgreSQL 17 server on one Windows 11 machine; this is the setup that was measured (`results/environment.json`). The production Ledgerline system runs the same stack in Docker on a company server; that deployment is out of scope here.

## Known limitations

* Synthetic workload. The generator follows the shape of the pilot data (round amounts, transit TINs, fees, terminal batches, faults), but the results are not measurements on real company data.
* The engine is rule-based and only matches when exactly one candidate fits; ambiguous lines need a person. One-to-many matching is supported only for terminal day batches, not for arbitrary splits.
* Matching latency grows faster than linearly at large sizes because buckets of equal round amounts grow with the data (see the paper, Discussion).
* No authentication or roles in the demo; no 1C import, cash desk, payroll or P&L (they exist in the full system and are out of scope).
* Usability (the proposal's original RQ3 with SUS) was not measured in this MVP and is planned for the capstone.

## AI use

Code, tests, benchmark scripts and documentation were written with the help of an AI coding assistant (Claude Code, Anthropic). See `docs/AI_DECLARATION.md`.

## License

MIT, see `LICENSE`.
