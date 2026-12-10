import { usd, uzs } from "@/lib/format";
import { agentBalances } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const rows = await agentBalances();
  return (
    <>
      <h1>Agents &amp; balances</h1>
      <p className="lead">Debt = goods sold − money confirmed (cash at the desk, non-cash through a reconciled bank line). Computed in one SQL aggregation from raw records.</p>
      <div className="panel">
        <table>
          <thead>
            <tr><th>Code</th><th>Agent</th><th>Region</th><th className="num">Sales, UZS</th><th className="num">Confirmed, UZS</th><th className="num">Reported, not confirmed</th><th className="num">Debt, UZS</th><th className="num">Debt, USD</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><a href={`/agents/${r.id}`}>{r.code}</a></td>
                <td>{r.name}</td>
                <td>{r.region}</td>
                <td className="num">{uzs(r.sales)}</td>
                <td className="num">{uzs(r.confirmed)}</td>
                <td className="num">{uzs(r.unconfirmed)}</td>
                <td className="num"><b>{uzs(r.debt)}</b></td>
                <td className="num">{usd(r.debt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
