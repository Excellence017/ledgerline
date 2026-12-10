import { ActionButton } from "@/components/ActionButton";
import { prisma } from "@/lib/db";
import { dayDate, uzs } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function QueuePage() {
  const lines = await prisma.bankLine.findMany({
    where: { status: "MANUAL_QUEUE" },
    orderBy: [{ day: "asc" }, { id: "asc" }],
    take: 50,
  });
  const ids = lines.flatMap((l) => ((l.candidates as string[][] | null) ?? []).flat());
  const payments = await prisma.agentPayment.findMany({ where: { id: { in: ids } }, include: { agent: true, client: true } });
  const byId = new Map(payments.map((p) => [p.id, p]));
  const total = await prisma.bankLine.count({ where: { status: "MANUAL_QUEUE" } });
  return (
    <>
      <h1>Manual queue</h1>
      <p className="lead">The engine never guesses: when more than one reported payment fits a bank credit, the line waits here and a person chooses. {total} lines waiting.</p>
      {lines.map((l) => (
        <div className="panel" key={l.id}>
          <h2>{dayDate(l.day)} · {uzs(Number(l.amount))} UZS · <span className="muted small">{l.purpose} · TIN {l.counterpartyTin ?? "—"} · {l.rule}</span></h2>
          <table>
            <thead><tr><th>Candidate</th><th>Agent</th><th>Client</th><th>Channel</th><th>Paid on</th><th className="num">Amount</th><th></th></tr></thead>
            <tbody>
              {((l.candidates as string[][] | null) ?? []).map((group, i) => (
                <tr key={i}>
                  <td>#{i + 1}{group.length > 1 ? ` (batch of ${group.length})` : ""}</td>
                  <td>{group.map((id) => byId.get(id)?.agent.code).filter((v, j, a) => a.indexOf(v) === j).join(", ")}</td>
                  <td className="small">{group.length === 1 ? `${byId.get(group[0])?.client.name} (TIN ${byId.get(group[0])?.client.tin ?? "—"})` : "several"}</td>
                  <td>{byId.get(group[0])?.channel}</td>
                  <td>{byId.get(group[0]) ? dayDate(byId.get(group[0])!.day) : ""}</td>
                  <td className="num">{uzs(group.reduce((s, id) => s + Number(byId.get(id)?.amount ?? 0), 0))}</td>
                  <td><ActionButton url="/api/match" body={{ lineId: l.id, paymentIds: group }} label="Choose" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {lines.length === 0 && <div className="panel muted">Queue is empty. Run reconciliation on the dashboard first.</div>}
    </>
  );
}
