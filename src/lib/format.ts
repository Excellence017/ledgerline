import { UZS_PER_USD } from "@/core/config";

const nf = new Intl.NumberFormat("en-US");
export const uzs = (v: number) => `${nf.format(Math.round(v))}`;
export const usd = (v: number) => `$${nf.format(Math.round(v / UZS_PER_USD))}`;
export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
/** Day index -> calendar date of the synthetic period (starts 1 Sep 2026). */
export const dayDate = (day: number) => {
  const d = new Date(Date.UTC(2026, 8, 1 + day));
  return d.toISOString().slice(0, 10);
};
