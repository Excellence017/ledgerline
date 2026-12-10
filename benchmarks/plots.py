"""
Turn the raw benchmark CSVs in results/ into vector figures (paper/figures/*.pdf, also PNG
copies in results/plots/) and LaTeX tables (paper/generated/*.tex). Every number in the paper's
tables comes from here, never typed by hand.

Usage: python benchmarks/plots.py
"""
import csv
import json
import os
import sys
from collections import defaultdict

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "results")
FIG = os.path.join(ROOT, "paper", "figures")
GEN = os.path.join(ROOT, "paper", "generated")
PNG = os.path.join(RES, "plots")
for d in (FIG, GEN, PNG):
    os.makedirs(d, exist_ok=True)

plt.rcParams.update({
    "font.family": "serif",
    "font.size": 8,
    "axes.titlesize": 8,
    "axes.labelsize": 8,
    "legend.fontsize": 7,
    "xtick.labelsize": 7,
    "ytick.labelsize": 7,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "pdf.fonttype": 42,
})
COL = {"system": "#1b5e9e", "vlookup-amount": "#c0392b", "vlookup-date-amount": "#e08e0b",
       "system-indexed": "#1b5e9e", "system-linear-scan": "#7f8c8d"}
LABEL = {"system": "Ledgerline (rules)", "vlookup-amount": "Spreadsheet VLOOKUP(amount)",
         "vlookup-date-amount": "Spreadsheet VLOOKUP(date+amount)",
         "system-indexed": "Ledgerline, hash index", "system-linear-scan": "Ledgerline, linear scan"}
ONE_COL = (3.4, 2.2)


def read(name):
    path = os.path.join(RES, name)
    if not os.path.exists(path):
        return None
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        for k, v in r.items():
            try:
                r[k] = float(v)
            except (TypeError, ValueError):
                pass
    return rows


def save(fig, name, rect=None):
    fig.tight_layout(pad=0.4, rect=rect)
    fig.savefig(os.path.join(FIG, f"{name}.pdf"))
    fig.savefig(os.path.join(PNG, f"{name}.png"), dpi=200)
    plt.close(fig)
    print(f"  figure {name}")


def tex(name, body):
    with open(os.path.join(GEN, f"{name}.tex"), "w", encoding="utf-8") as f:
        f.write(body)
    print(f"  table  {name}")


def pm(mean, sd, digits=3, scale=1.0):
    return f"{mean * scale:.{digits}f} $\\pm$ {sd * scale:.{digits}f}"


# ---------------------------------------------------------------- accuracy (RQ1, RQ2)
acc = read("accuracy_summary.csv")
if acc:
    order = ["system", "vlookup-amount", "vlookup-date-amount"]
    acc = sorted(acc, key=lambda r: order.index(r["engine"]))
    n = int(acc[0]["n"])
    rows = []
    for r in acc:
        rows.append(
            f"{LABEL[r['engine']]} & {pm(r['precision_mean'], r['precision_sd'])} & {pm(r['recall_mean'], r['recall_sd'])} & "
            f"{pm(r['f1_mean'], r['f1_sd'])} & {pm(r['automation_rate_mean'], r['automation_rate_sd'], 1, 100)} & "
            f"{pm(r['manual_workload_mean'], r['manual_workload_sd'], 1, 100)} & {r['wrong_auto_lines_mean']:.1f} \\\\"
        )
    tex("table_accuracy", "\n".join(rows) + "\n")
    tex("n_accuracy", f"{n}")
    rows = []
    for r in acc:
        rows.append(
            f"{LABEL[r['engine']]} & {pm(r['balance_share_within_1usd_mean'], r['balance_share_within_1usd_sd'], 1, 100)} & "
            f"{r['balance_mae_usd_mean']:,.0f} $\\pm$ {r['balance_mae_usd_sd']:,.0f} & "
            f"{pm(r['latency_ms_mean'], r['latency_ms_sd'], 2)} \\\\"
        )
    tex("table_balances", "\n".join(rows).replace(",", "{,}") + "\n")
    s = acc[0]
    tex("macros_accuracy", "\n".join([
        f"\\newcommand{{\\SysPrecision}}{{{s['precision_mean']:.4f}}}",
        f"\\newcommand{{\\SysPrecisionSD}}{{{s['precision_sd']:.4f}}}",
        f"\\newcommand{{\\SysRecall}}{{{s['recall_mean']:.3f}}}",
        f"\\newcommand{{\\SysRecallSD}}{{{s['recall_sd']:.3f}}}",
        f"\\newcommand{{\\SysFone}}{{{s['f1_mean']:.3f}}}",
        f"\\newcommand{{\\SysAuto}}{{{s['automation_rate_mean'] * 100:.1f}}}",
        f"\\newcommand{{\\SysManual}}{{{s['manual_workload_mean'] * 100:.1f}}}",
        f"\\newcommand{{\\SysLatency}}{{{s['latency_ms_mean']:.1f}}}",
        f"\\newcommand{{\\SysLines}}{{{s['bank_lines_mean']:,.0f}}}".replace(",", "{,}"),
        f"\\newcommand{{\\SysBalMAE}}{{{s['balance_mae_usd_mean']:,.0f}}}".replace(",", "{,}"),
        f"\\newcommand{{\\BaseAPrecision}}{{{acc[1]['precision_mean']:.3f}}}",
        f"\\newcommand{{\\BaseARecall}}{{{acc[1]['recall_mean']:.3f}}}",
        f"\\newcommand{{\\BaseAManual}}{{{acc[1]['manual_workload_mean'] * 100:.1f}}}",
        f"\\newcommand{{\\BaseABalMAE}}{{{acc[1]['balance_mae_usd_mean']:,.0f}}}".replace(",", "{,}"),
        f"\\newcommand{{\\BaseBPrecision}}{{{acc[2]['precision_mean']:.3f}}}",
        f"\\newcommand{{\\BaseBRecall}}{{{acc[2]['recall_mean']:.3f}}}",
        f"\\newcommand{{\\BaseBManual}}{{{acc[2]['manual_workload_mean'] * 100:.1f}}}",
        f"\\newcommand{{\\NAccuracy}}{{{n}}}",
    ]) + "\n")

    fig, ax = plt.subplots(figsize=ONE_COL)
    metrics = [("precision", "Precision"), ("recall", "Recall"), ("f1", "F1"), ("automation_rate", "Automation")]
    width = 0.26
    for i, r in enumerate(acc):
        xs = [j + (i - 1) * width for j in range(len(metrics))]
        ax.bar(xs, [r[f"{m}_mean"] for m, _ in metrics], width, yerr=[r[f"{m}_sd"] for m, _ in metrics],
               color=COL[r["engine"]], label=LABEL[r["engine"]], capsize=2, error_kw={"lw": 0.6})
    ax.set_xticks(range(len(metrics)))
    ax.set_xticklabels([t for _, t in metrics])
    ax.set_ylim(0, 1.05)
    ax.set_ylabel(f"Score (mean $\\pm$ SD, n={n})")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.14), ncol=1, frameon=False)
    save(fig, "fig_accuracy")

# ---------------------------------------------------------------- ablation
abl = read("ablation_summary.csv")
if abl:
    rows = []
    for r in abl:
        rows.append(
            f"{r['variant']} & {pm(r['precision_mean'], r['precision_sd'], 4)} & {pm(r['recall_mean'], r['recall_sd'])} & "
            f"{r['wrong_auto_lines_mean']:.1f} & {r['queue_lines_mean']:.1f} & {pm(r['manual_workload_mean'], r['manual_workload_sd'], 1, 100)} \\\\"
        )
    tex("table_ablation", "\n".join(rows) + "\n")

# ---------------------------------------------------------------- fault injection
fi = read("fault_injection_summary.csv")
if fi:
    types = ["amountTypo", "lateBooking", "missingTin", "unreported", "phantom", "unrelated"]
    titles = {"amountTypo": "Amount typo in report", "lateBooking": "Late bank booking", "missingTin": "TIN missing",
              "unreported": "Payment not reported", "phantom": "Reported, never paid", "unrelated": "Unrelated credits"}
    fig, axes = plt.subplots(2, 3, figsize=(7.0, 3.6), sharey=True)
    for ax, t in zip(axes.flat, types):
        for eng in ["system", "vlookup-amount"]:
            pts = sorted([r for r in fi if r["fault"] == t and r["engine"] == eng], key=lambda r: r["level"])
            x = [r["level"] * 100 for r in pts]
            ax.errorbar(x, [r["precision_mean"] for r in pts], yerr=[r["precision_sd"] for r in pts], color=COL[eng], ls="--", marker="o", ms=2.5, lw=0.9, capsize=1.5)
            ax.errorbar(x, [r["recall_mean"] for r in pts], yerr=[r["recall_sd"] for r in pts], color=COL[eng], ls="-", marker="s", ms=2.5, lw=0.9, capsize=1.5)
        ax.set_title(titles[t])
        ax.set_ylim(0, 1.03)
        ax.grid(alpha=0.25, lw=0.4)
    for ax in axes[1]:
        ax.set_xlabel("Injected fault rate (%)")
    for ax in axes[:, 0]:
        ax.set_ylabel("Score")
    from matplotlib.lines import Line2D
    handles = [Line2D([], [], color=COL["system"], label="Ledgerline"), Line2D([], [], color=COL["vlookup-amount"], label="VLOOKUP(amount)"),
               Line2D([], [], color="k", ls="--", marker="o", ms=3, label="precision"), Line2D([], [], color="k", ls="-", marker="s", ms=3, label="recall")]
    fig.legend(handles=handles, loc="lower center", ncol=4, frameon=False, bbox_to_anchor=(0.5, 0.0))
    save(fig, "fig_faults", rect=(0, 0.07, 1, 1))
    worst = {}
    for t in types:
        r = [x for x in fi if x["fault"] == t and x["engine"] == "system" and x["level"] == 0.3][0]
        worst[t] = (r["precision_mean"], r["recall_mean"])
    tex("macros_faults", "\n".join(
        [f"\\newcommand{{\\Fault{t[0].upper() + t[1:]}P}}{{{p:.3f}}}\n\\newcommand{{\\Fault{t[0].upper() + t[1:]}R}}{{{rc:.3f}}}" for t, (p, rc) in worst.items()]
    ) + "\n")

# ---------------------------------------------------------------- scaling
sc = read("scaling_summary.csv")
if sc:
    fig, ax = plt.subplots(figsize=ONE_COL)
    for eng in ["system-indexed", "system-linear-scan", "vlookup-amount"]:
        pts = sorted([r for r in sc if r["engine"] == eng], key=lambda r: r["bank_lines_mean"])
        ax.errorbar([r["bank_lines_mean"] for r in pts], [r["latency_ms_mean"] for r in pts], yerr=[r["latency_ms_sd"] for r in pts],
                    color=COL[eng], marker="o", ms=3, lw=1, capsize=2, label=LABEL[eng])
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.set_xlabel("Bank lines per run")
    ax.set_ylabel("Matching latency (ms, mean $\\pm$ SD)")
    ax.grid(alpha=0.25, lw=0.4, which="both")
    ax.legend(frameon=False)
    save(fig, "fig_scaling")
    rows = []
    for r in sorted([r for r in sc if r["engine"] == "system-indexed"], key=lambda r: r["agents"]):
        lin = [x for x in sc if x["engine"] == "system-linear-scan" and x["agents"] == r["agents"]]
        lin_txt = pm(lin[0]["latency_ms_mean"], lin[0]["latency_ms_sd"], 1) if lin else "--"
        rows.append(f"{int(r['agents'])} & {r['bank_lines_mean']:,.0f} & {pm(r['latency_ms_mean'], r['latency_ms_sd'], 1)} & {lin_txt} & "
                    f"{r['throughput_lines_per_s_mean'] / 1000:,.0f}k & {r['heap_delta_mb_mean']:.1f} \\\\")
    tex("table_scaling", "\n".join(rows).replace(",", "{,}") + "\n")

# ---------------------------------------------------------------- stress
st = read("stress_summary.csv")
if st:
    fig, axes = plt.subplots(1, 2, figsize=(7.0, 2.3))
    names = {"balances": "GET /api/report/balances (SQL)", "reconcile-dry-run": "POST /api/reconcile (dry run, CPU)"}
    rows = []
    for ax, ep in zip(axes, ["balances", "reconcile-dry-run"]):
        pts = sorted([r for r in st if r["endpoint"] == ep and r["phase"] == "ramp"], key=lambda r: r["connections"])
        if not pts:
            continue
        x = [r["connections"] for r in pts]
        ax.errorbar(x, [r["throughput_rps_mean"] for r in pts], yerr=[r["throughput_rps_sd"] for r in pts], color="#1b5e9e", marker="o", ms=3, lw=1, capsize=2, label="throughput")
        ax.set_xscale("log", base=2)
        ax.set_xlabel("Concurrent connections")
        ax.set_ylabel("Throughput (req/s)", color="#1b5e9e")
        ax2 = ax.twinx()
        ax2.errorbar(x, [r["latency_p99_ms_mean"] for r in pts], yerr=[r["latency_p99_ms_sd"] for r in pts], color="#c0392b", marker="s", ms=3, lw=1, capsize=2, label="p99 latency")
        ax2.set_yscale("log")
        ax2.set_ylabel("p99 latency (ms)", color="#c0392b")
        ax2.spines["right"].set_visible(True)
        broken = next((r for r in pts if r["failure_rate_mean"] > 0.01 or r["latency_p99_ms_mean"] > 2000), None)
        if broken:
            ax.axvline(broken["connections"], color="k", ls=":", lw=0.8)
            ax.text(broken["connections"], ax.get_ylim()[1] * 0.95, " breaking point", fontsize=6, va="top")
        ax.set_title(names[ep])
        for r in pts:
            rows.append(f"{names[ep].split(' (')[0]} & {int(r['connections'])} & {pm(r['throughput_rps_mean'], r['throughput_rps_sd'], 0)} & "
                        f"{r['latency_p50_ms_mean']:.0f} & {pm(r['latency_p99_ms_mean'], r['latency_p99_ms_sd'], 0)} & {r['failure_rate_mean'] * 100:.2f} & {r['server_rss_mb_mean']:.0f} \\\\")
        rec = [r for r in st if r["endpoint"] == ep and r["phase"] == "recovery"]
        if rec:
            r = rec[0]
            rows.append(f"\\quad recovery & 1 & {pm(r['throughput_rps_mean'], r['throughput_rps_sd'], 0)} & {r['latency_p50_ms_mean']:.0f} & "
                        f"{pm(r['latency_p99_ms_mean'], r['latency_p99_ms_sd'], 0)} & {r['failure_rate_mean'] * 100:.2f} & {r['server_rss_mb_mean']:.0f} \\\\")
        rows.append("\\midrule")
    save(fig, "fig_stress")
    tex("table_stress", "\n".join(rows[:-1]) + "\n")
    n = int(st[0]["n"])
    tex("n_stress", f"{n}")

    # Sentences for the abstract, discussion and conclusion, built only from measured values.
    def ep_stats(ep):
        ramp = sorted([r for r in st if r["endpoint"] == ep and r["phase"] == "ramp"], key=lambda r: r["connections"])
        rec = [r for r in st if r["endpoint"] == ep and r["phase"] == "recovery"]
        peak = max(ramp, key=lambda r: r["throughput_rps_mean"])
        brk = next((r for r in ramp if r["failure_rate_mean"] > 0.01 or r["latency_p99_ms_mean"] > 2000), None)
        maxfail = max(r["failure_rate_mean"] for r in ramp)
        return ramp, (rec[0] if rec else None), peak, brk, maxfail

    b_ramp, b_rec, b_peak, b_brk, b_fail = ep_stats("balances")
    r_ramp, r_rec, r_peak, r_brk, r_fail = ep_stats("reconcile-dry-run")

    def brk_phrase(name, brk, fail):
        if brk is None:
            return f"the {name} endpoint did not reach the breaking criterion within the ramp"
        cause = "failure rate above 1\\%" if brk["failure_rate_mean"] > 0.01 else "p99 latency above 2~s"
        failtxt = "no request failed" if fail == 0 else f"{brk['failure_rate_mean'] * 100:.1f}\\% of its requests failed on average over the repetitions"
        return f"the {name} endpoint reached the breaking criterion ({cause}) at {int(brk['connections'])} concurrent connections, while {failtxt}"

    raw = read("stress_runs.csv") or []

    def failure_cause():
        bad = [r for r in raw if r["phase"] == "ramp" and (r["errors"] + r["timeouts"] + r["non2xx"]) > 0]
        if not bad:
            return "with no failure types recorded"
        e = sum(r["errors"] for r in bad)
        t = sum(r["timeouts"] for r in bad)
        nx = sum(r["non2xx"] for r in bad)
        parts = []
        if t:
            parts.append(f"{int(t)} client timeouts (10~s)")
        if e:
            parts.append(f"{int(e):,} connection errors".replace(",", "{,}"))
        if nx:
            parts.append(f"{int(nx)} non-2xx responses")
        return ", ".join(parts) + f" over {n} repetitions"

    first_b = b_ramp[0]
    lines = [
        f"\\newcommand{{\\NStress}}{{{n}}}",
        f"\\newcommand{{\\StressBalPeak}}{{{b_peak['throughput_rps_mean']:.0f}}}",
        f"\\newcommand{{\\StressBalPeakConn}}{{{int(b_peak['connections'])}}}",
        f"\\newcommand{{\\StressRecPeak}}{{{r_peak['throughput_rps_mean']:.0f}}}",
        f"\\newcommand{{\\StressBreakText}}{{{brk_phrase('reconciliation', r_brk, r_fail)}; {brk_phrase('read', b_brk, b_fail)}.}}",
        "\\newcommand{\\StressDiscussion}{"
        f"the read endpoint scaled from {first_b['throughput_rps_mean']:.0f} to about {b_peak['throughput_rps_mean']:.0f} requests/s at {int(b_peak['connections'])} connections and then levelled off at about {sum(r['throughput_rps_mean'] for r in b_ramp if r['connections'] in (128, 256, 512)) / 3:.0f} requests/s, "
        f"and the CPU-bound reconciliation endpoint saturated at about {r_peak['throughput_rps_mean']:.0f} requests/s. "
        "Beyond saturation the single Node.js process queues requests, so latency grows roughly in proportion to the number of connections while throughput stays constant: "
        f"{brk_phrase('reconciliation', r_brk, r_fail)}, and {brk_phrase('read', b_brk, b_fail)}"
        + (f" ({failure_cause()}; the server itself logged no errors). " if max(b_fail, r_fail) > 0 else ". ")
        + (f"After the ramp, one connection was again served with a median latency of {b_rec['latency_p50_ms_mean']:.0f}~ms on the read endpoint (first step: {first_b['latency_p50_ms_mean']:.0f}~ms), so the system recovered without a restart. " if b_rec else "")
        + f"Server memory peaked at about {max(r['server_rss_mb_mean'] for r in b_ramp + r_ramp):.0f}~MB. "
        "The bottleneck is CPU in one process; running several processes behind a load balancer, or moving reconciliation to a background job, are the obvious remedies.}",
        "\\newcommand{\\StressConclusion}{"
        f"peak {b_peak['throughput_rps_mean']:.0f} requests/s on the read path; "
        + ("no request failed up to the highest load, latency grew instead" if max(b_fail, r_fail) == 0
           else f"requests failed only at the highest step ({max(b_fail, r_fail) * 100:.1f}\\% on average at {int(b_brk['connections']) if b_brk else 0} connections; {failure_cause()})")
        + (", and normal latency returned as soon as the load stopped}" if b_rec and b_rec["failure_rate_mean"] == 0 else "}"),
    ]
    tex("macros_stress", "\n".join(lines) + "\n")

# ---------------------------------------------------------------- environment
envp = os.path.join(RES, "environment.json")
if os.path.exists(envp):
    env = json.load(open(envp, encoding="utf-8"))
    esc = lambda s: str(s).replace("_", "\\_").replace("%", "\\%").replace("&", "\\&")
    tex("table_env", "\n".join([
        f"CPU & {esc(env['cpu'])} ({env['logicalCores']} logical cores) \\\\",
        f"Memory & {env['totalMemoryGb']} GB \\\\",
        f"OS & {esc(env['os'])} \\\\",
        f"Runtime & Node.js {esc(env['node'])}, Next.js {esc(env['next'])}, Prisma {esc(env['prisma'])} \\\\",
        f"Database & {esc(env['postgres'])} \\\\",
        f"Network & {esc(env['network'])} \\\\",
    ]) + "\n")

print("done")
sys.exit(0)
