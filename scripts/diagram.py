"""Draw the MVP architecture (same blocks as Fig. 1 of the paper) for the slides and docs.
Usage: python scripts/diagram.py  -> docs/architecture.png and docs/architecture.pdf"""
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs")
os.makedirs(OUT, exist_ok=True)

fig, ax = plt.subplots(figsize=(7.2, 3.3))
ax.set_xlim(0, 100)
ax.set_ylim(0, 46)
ax.axis("off")

CORE = "#fbe3c4"
DATA = "#d6e4f5"
PLAIN = "#ffffff"


def box(x, y, w, h, text, color=PLAIN, bold=False):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.4,rounding_size=1.2", fc=color, ec="#333", lw=0.9))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=8.5, family="sans-serif", weight="bold" if bold else "normal")
    return (x, y, w, h)


def arrow(x1, y1, x2, y2, label=None):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=10, lw=0.9, color="#333"))
    if label:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2 + 1.2, label, fontsize=7, ha="center", color="#555")


box(1, 34, 20, 9, "Browser UI\nNext.js pages")
box(29, 34, 30, 9, "API route handlers\n+ telemetry & error wrapper", bold=True)
box(66, 34, 17, 9, "Data-access layer\n(Prisma)", DATA)
box(66, 18, 17, 9, "PostgreSQL 17\n3NF, BIGINT money", DATA)
box(1, 18, 20, 9, "Bank CSV parser\nwhole-file check", CORE)
box(30, 18, 26, 9, "Reconciliation engine\nAlgorithm 1 (abstaining)", CORE, bold=True)
box(30, 3, 26, 9, "Ledger & metrics\nagent debt, P/R/F1", CORE)
box(1, 3, 20, 9, "Telemetry CSV\n+ live dashboard")
box(87, 18, 12, 25, "Bench\nharness\n\ncore:\naccuracy\nablation\nfaults\nscaling\n\nHTTP:\nstress")

arrow(21.5, 38.5, 28.5, 38.5, "HTTP")
arrow(59.5, 38.5, 65.5, 38.5)
arrow(74.5, 33.5, 74.5, 27.5, "SQL")
arrow(43, 33.5, 43, 27.5)
arrow(33, 33.5, 15, 27.5)
arrow(43, 17.5, 43, 12.5)
arrow(30, 34, 21.5, 8)
ax.text(28.5, 1.0, "orange = pure TypeScript core (no I/O), runs in the server and in the benchmarks", fontsize=7, color="#555")

fig.tight_layout(pad=0.2)
fig.savefig(os.path.join(OUT, "architecture.png"), dpi=220)
fig.savefig(os.path.join(OUT, "architecture.pdf"))
print("docs/architecture.png")
