/** Business constants of the synthetic company (documented in the paper, Table "Parameters"). */
export const FEES = {
  /** QR provider keeps 1% of every payment. */
  qr: 0.01,
  /** Card acquirer keeps 1.5% of each daily terminal batch. */
  terminal: 0.015,
} as const;

/** Transit identifiers: every QR or terminal credit carries the provider's TIN, not the client's. */
export const TRANSIT_TIN = {
  qr: "300000001",
  terminal: "300000002",
} as const;

/** Exchange rate used to express tolerances and errors in US dollars. */
export const UZS_PER_USD = 12_800;

/** Matching windows in days: the bank books money on or after the payment day. */
export const WINDOWS = {
  transfer: { before: 0, after: 4 },
  qr: { before: 0, after: 1 },
  terminal: { before: 1, after: 2 }, // batch of day d is credited on d+1 or d+2
} as const;

/** A balance is "correct" if it differs from the truth by less than this many US dollars. */
export const BALANCE_TOLERANCE_USD = 1;
