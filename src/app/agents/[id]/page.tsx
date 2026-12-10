import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { dayDate, uzs } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const agent = await prisma.agent.findUnique({
    where: { id },
    include: {
      trips: { orderBy: { startDay: "asc" } },
      payments: { orderBy: [{ day: "asc" }, { id: "asc" }], include: { client: true, allocations: { include: { line: true } } } },
    },
  });
  if (!agent) notFound();
  const salesByTrip = await prisma.sale.groupBy({ by: ["tripId"], where: { agentId: id }, _sum: { amount: true }, _count: { _all: true } });
  const salesMap = new Map(salesByTrip.map((s) => [s.tripId, s]));
  return (
    <>
      <h1>{agent.code} · {agent.name}</h1>
      <p className="lead">{agent.region} · {agent.trips.length} trips · {agent.payments.length} reported payments</p>
      <div className="panel">
        <h2>Trips</h2>
        <table>
          <thead><tr><th>Trip</th><th>From</th><th>To</th><th className="num">Sales</th><th className="num">Amount, UZS</th></tr></thead>
          <tbody>
            {agent.trips.map((t) => (
              <tr key={t.id}><td>{t.id}</td><td>{dayDate(t.startDay)}</td><td>{dayDate(t.endDay)}</td>
                <td className="num">{salesMap.get(t.id)?._count._all ?? 0}</td>
                <td className="num">{uzs(Number(salesMap.get(t.id)?._sum.amount ?? 0))}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel">
        <h2>Payments and how each was confirmed</h2>
        <table>
          <thead><tr><th>Date</th><th>Client</th><th>Channel</th><th className="num">Amount, UZS</th><th>Confirmation</th></tr></thead>
          <tbody>
            {agent.payments.map((p) => {
              const a = p.allocations[0];
              return (
                <tr key={p.id}>
                  <td>{dayDate(p.day)}</td>
                  <td className="small">{p.client.name}</td>
                  <td>{p.channel}</td>
                  <td className="num">{uzs(Number(p.amount))}</td>
                  <td className="small">
                    {p.channel === "CASH" ? <span className="badge b-AUTO">cash desk</span>
                      : a ? <><span className={`badge b-${a.status}`}>{a.status}</span> bank line {dayDate(a.line.day)} · {uzs(Number(a.line.amount))}</>
                      : <span className="badge b-UNMATCHED">not confirmed</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
