import { TelemetryLive } from "@/components/TelemetryLive";

export const dynamic = "force-dynamic";

export default function TelemetryPage() {
  return (
    <>
      <h1>Live telemetry</h1>
      <p className="lead">Every API request is timed on the server. Start the stress test (<code>npm run bench:stress</code>) and watch throughput, latency and memory react. Raw records: <code>results/telemetry/server-&lt;date&gt;.csv</code>.</p>
      <TelemetryLive />
    </>
  );
}
