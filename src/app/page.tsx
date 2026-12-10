import { ActionButton } from "@/components/ActionButton";
import { evaluateAgainstTruth } from "@/lib/evaluation";
import { pct, usd } from "@/lib/format";
import { agentBalances, dashboardStats } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const [stats, balances, evaluation] = await Promise.all([dashboardStats(), agentBalances(), evaluateAgainstTruth()]);
  const s = stats.status as Record<string, number | undefined>;
  const reconciled = (s.AUTO ?? 0) + (s.MANUAL ?? 0);
  const totalDebt = balances.reduce((a, b) => a + b.debt, 0);
  const unconfirmed = balances.reduce((a, b) => a + b.unconfirmed, 0);
  return (
    <>
      <h1>Dashboard</h1>
      <p className="lead">Agents sell goods on trips and collect money in cash, by transfer, QR and card terminal. The system matches every bank credit to the payments agents reported.</p>
      <div className="grid">
        <Card label="Agents" value={stats.agents} />
        <Card label="Reported payments" value={stats.payments.toLocaleString("en-US")} />
        <Card label="Bank lines" value={stats.lines.toLocaleString("en-US")} hint={`${s.NEW ?? 0} not processed`} />
        <Card label="Reconciled" value={stats.lines ? pct(reconciled / stats.lines) : "—"} hint={`${s.AUTO ?? 0} auto · ${s.MANUAL ?? 0} manual`} />
        <Card label="Manual queue" value={s.MANUAL_QUEUE ?? 0} hint={`${s.UNMATCHED ?? 0} unmatched`} />
        <Card label="Total agent debt" value={usd(totalDebt)} hint={`${usd(unconfirmed)} reported but not confirmed`} />
      </div>
      <div className="panel">
        <h2>Reconciliation</h2>
        <div className="row">
          <ActionButton url="/api/reconcile" body={{ persist: true }} label="Run reconciliation" primary />
          <ActionButton url="/api/reconcile/reset" label="Reset results" confirm="Remove all matches and start again?" />
        </div>
      </div>
      {evaluation && (
        <div className="panel">
          <h2>Accuracy against ground truth <span className="muted small">(synthetic data: the true answer is known)</span></h2>
          <div className="grid">
            <Card label="Precision" value={pct(evaluation.precision, 2)} hint={`${evaluation.fp} wrong pairs`} />
            <Card label="Recall" value={pct(evaluation.recall, 2)} hint={`${evaluation.fn} missed pairs`} />
            <Card label="F1" value={evaluation.f1.toFixed(4)} />
            <Card label="Automation rate" value={pct(evaluation.automationRate)} hint="lines settled without a person" />
          </div>
        </div>
      )}
    </>
  );
}

function Card({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
