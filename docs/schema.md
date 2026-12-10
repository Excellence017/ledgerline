# Database schema

PostgreSQL 17, managed by Prisma migrations (`prisma/migrations`). Third normal form: every non-key
attribute depends on the whole key and nothing but the key; there are no derived totals stored.
Money is `BIGINT` whole Uzbek sum (exact integer arithmetic, no floating point).

```
Agent 1──* Client
Agent 1──* Trip 1──* Sale *──1 Client
Agent 1──* AgentPayment *──1 Trip, *──1 Client
BankLine 1──* BankAllocation *──1 AgentPayment      (paymentId UNIQUE: a payment is settled at most once)
AuditEvent (append-only log of imports, reconciliation runs, manual matches, resets)
```

| Table | Key | Important columns and constraints | Purpose |
|-------|-----|-----------------------------------|---------|
| Agent | id | code UNIQUE | Field sales agent |
| Client | id | tin NULL (cash-only shops), agentId FK, index on tin | Retail shop |
| Trip | id | agentId FK, startDay, endDay | One sales trip |
| Sale | id | tripId, agentId, clientId FKs; amount BIGINT; index agentId | Goods sold |
| AgentPayment | id | channel ENUM(CASH, TRANSFER, QR, TERMINAL); amount BIGINT; indexes (agentId, channel), (channel, amount) | Payment as reported by the agent |
| BankLine | id | externalRef UNIQUE; amount BIGINT; counterpartyTin NULL; status; rule; candidates JSON; indexes status, day | One credit of an imported statement |
| BankAllocation | id | lineId FK ON DELETE CASCADE; paymentId FK UNIQUE; status ENUM(AUTO, MANUAL); index lineId | Which payments a bank line settles |
| AuditEvent | id | action, detail JSON, at | Audit trail |

Design decisions

* `externalRef UNIQUE` makes re-importing the same statement idempotent (`createMany ... skipDuplicates`).
* `BankAllocation.paymentId UNIQUE` puts the "never allocate one payment twice" rule into the database,
  so even a bug in the engine or a concurrent manual match cannot violate it.
* A line may own several allocations, which represents one terminal credit settling a whole day batch.
* `candidates` is stored as JSON on queued lines only; it is a snapshot shown to a person, not a relation.
* Day indices instead of dates keep the synthetic period simple; the UI converts them to dates (period starts 1 Sep 2026).

Scaling (what happens at 100x data): the balance query is three grouped aggregations joined by agent;
with indexes on `agentId` it is linear in the number of sales and payments. The reconciliation engine
loads open lines and free payments into memory (about 36 MB of heap at 46,000 lines, see results/scaling_summary.csv);
at 100x the monthly volume the run should be partitioned by month or by bank account.
