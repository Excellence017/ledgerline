"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Calls an API route and shows its JSON answer (or error) under the button. */
export function ActionButton(props: { url: string; body?: unknown; label: string; primary?: boolean; confirm?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function run() {
    if (props.confirm && !window.confirm(props.confirm)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(props.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(props.body ?? {}),
      });
      const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      setMsg({ ok: res.ok, text: res.ok ? summarize(data) : `${data.error ?? "Error"}${data.details ? "\n" + [].concat(data.details).join("\n") : ""}` });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: `Network error: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button className={props.primary ? "primary" : undefined} disabled={busy} onClick={run}>
        {busy ? "Working…" : props.label}
      </button>
      {msg && <div className={`msg ${msg.ok ? "ok" : "err"}`}>{msg.text}</div>}
    </div>
  );
}

function summarize(data: Record<string, unknown>): string {
  return Object.entries(data)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v, (_k, x) => (typeof x === "number" ? Math.round(x * 10) / 10 : x)) : v}`)
    .join("\n");
}
