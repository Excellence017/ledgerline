"use client";
import { useEffect, useState } from "react";

interface Snapshot {
  requests: number;
  throughputRps: number;
  p50: number;
  p95: number;
  p99: number;
  errorRate: number;
  rssMb: number;
  heapMb: number;
  uptimeSec: number;
  series: { t: number; rps: number; p95: number; errors: number }[];
}

export function TelemetryLive() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [memory, setMemory] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch("/api/telemetry?window=60", { cache: "no-store" });
        const data: Snapshot = await res.json();
        if (!alive) return;
        setSnap(data);
        setMemory((m) => [...m.slice(-59), data.rssMb]);
        setError(null);
      } catch (e) {
        if (alive) setError(`Server not reachable: ${(e as Error).message}`);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (!snap) return <div className="panel muted">{error ?? "Waiting for data…"}</div>;
  return (
    <>
      {error && <div className="msg err">{error}</div>}
      <div className="grid">
        <Card label="Throughput" value={`${snap.throughputRps.toFixed(0)} req/s`} hint="last 5 s" />
        <Card label="Latency p50" value={`${snap.p50.toFixed(1)} ms`} hint="last 60 s" />
        <Card label="Latency p95" value={`${snap.p95.toFixed(1)} ms`} hint={`p99 ${snap.p99.toFixed(1)} ms`} />
        <Card label="Error rate" value={`${(snap.errorRate * 100).toFixed(2)}%`} hint={`${snap.requests} requests / 60 s`} />
        <Card label="Memory (RSS)" value={`${snap.rssMb.toFixed(0)} MB`} hint={`heap ${snap.heapMb.toFixed(0)} MB`} />
        <Card label="Uptime" value={`${snap.uptimeSec} s`} />
      </div>
      <div className="panel"><h2>Requests per second</h2><Spark values={snap.series.map((s) => s.rps)} color="#8a6d1f" unit="req/s" /></div>
      <div className="panel"><h2>Latency p95 per second</h2><Spark values={snap.series.map((s) => s.p95)} color="#2b5c9e" unit="ms" /></div>
      <div className="panel"><h2>Server errors per second</h2><Spark values={snap.series.map((s) => s.errors)} color="#b3261e" unit="errors" /></div>
      <div className="panel"><h2>Memory (RSS), last 60 s</h2><Spark values={memory} color="#1f7a4d" unit="MB" /></div>
    </>
  );
}

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

function Spark({ values, color, unit }: { values: number[]; color: string; unit: string }) {
  const w = 900;
  const h = 130;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 10 - (v / max) * (h - 25)).toFixed(1)}`).join(" ");
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`chart in ${unit}`}>
      <line x1="0" y1={h - 10} x2={w} y2={h - 10} stroke="#ddd" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <text x="4" y="12" fontSize="11" fill="#888">max {max.toFixed(1)} {unit}</text>
    </svg>
  );
}
