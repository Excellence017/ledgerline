"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function UploadStatement() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/import/bank", { method: "POST", body: form });
      const data = await res.json();
      setMsg(
        res.ok
          ? { ok: true, text: `Imported ${data.inserted} lines (${data.duplicates} duplicates skipped) in ${Math.round(data.ms)} ms` }
          : { ok: false, text: `${data.error}\n${(data.details ?? []).join("\n")}` },
      );
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: `Network error: ${(err as Error).message}` });
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }
  return (
    <div>
      <label className="btn">
        {busy ? "Importing…" : "Import bank statement (CSV)"}
        <input type="file" accept=".csv,text/csv" onChange={onChange} disabled={busy} hidden />
      </label>
      {msg && <div className={`msg ${msg.ok ? "ok" : "err"}`}>{msg.text}</div>}
    </div>
  );
}
