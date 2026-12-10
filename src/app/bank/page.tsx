import { ActionButton } from "@/components/ActionButton";
import { UploadStatement } from "@/components/UploadStatement";
import { prisma } from "@/lib/db";
import { dayDate, uzs } from "@/lib/format";

export const dynamic = "force-dynamic";

const STATUSES = ["ALL", "NEW", "AUTO", "MANUAL", "MANUAL_QUEUE", "UNMATCHED"] as const;

export default async function BankPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number]) ? sp.status! : "ALL";
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const where = status === "ALL" ? {} : { status };
  const [total, lines] = await Promise.all([
    prisma.bankLine.count({ where }),
    prisma.bankLine.findMany({
      where,
      orderBy: [{ day: "asc" }, { id: "asc" }],
      skip: (page - 1) * 100,
      take: 100,
      include: { allocations: { include: { payment: { include: { agent: true } } } } },
    }),
  ]);
  return (
    <>
      <h1>Bank statement</h1>
      <p className="lead">Import a statement, run the engine, and see how every credit was explained. The file is accepted only if every line is valid and the footer total matches.</p>
      <div className="panel row">
        <UploadStatement />
        <ActionButton url="/api/reconcile" body={{ persist: true }} label="Run reconciliation" primary />
      </div>
      <div className="panel">
        <div className="filters small" style={{ marginBottom: 10 }}>
          {STATUSES.map((s) => (
            <a key={s} href={`/bank?status=${s}`} style={{ fontWeight: s === status ? 700 : 400 }}>{s}</a>
          ))}
          <span className="muted">· {total.toLocaleString("en-US")} lines</span>
        </div>
        <table>
          <thead>
            <tr><th>Date</th><th className="num">Amount, UZS</th><th>TIN</th><th>Purpose</th><th>Status</th><th>Rule</th><th>Settles</th></tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>{dayDate(l.day)}</td>
                <td className="num">{uzs(Number(l.amount))}</td>
                <td className="small">{l.counterpartyTin ?? "—"}</td>
                <td className="small">{l.purpose}</td>
                <td><span className={`badge b-${l.status}`}>{l.status}</span></td>
                <td className="small muted">{l.rule ?? ""}</td>
                <td className="small">
                  {l.allocations.map((a) => (
                    <div key={a.id}>{a.payment.agent.code} · {a.payment.channel} · {uzs(Number(a.payment.amount))}</div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 10 }}>
          {page > 1 && <a href={`/bank?status=${status}&page=${page - 1}`}>← previous</a>}
          {page * 100 < total && <a href={`/bank?status=${status}&page=${page + 1}`}>next →</a>}
        </div>
      </div>
    </>
  );
}
