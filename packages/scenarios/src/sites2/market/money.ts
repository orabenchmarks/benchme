import type { MarketProblem } from "./types.js";

/**
 * Money inside the store's rules is whole cents, so no sum drifts; at every boundary (rows, tools, REST) it is
 * dollars with two decimals, as the scenario keeps it.
 */
export const toCents = (dollars: number): number => Math.round(dollars * 100);
export const fromCents = (cents: number): number => cents / 100;

/** "$1,234.56" */
export const formatMoney = (dollars: number): string => `$${dollars.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

/** `cents` × `bp` / 10 000, rounded half up: a percentage of an amount (a discount, a tax). */
export const bpOf = (cents: number, bp: number): number => Math.floor((cents * bp + 5000) / 10000);

/**
 * `total` cents shared out by `weights`, to the cent, the shares adding up to exactly `total` (largest remainder: the
 * cents that rounding leaves over go to the shares that lost most, earliest first). A weight of 0 gets nothing.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total === 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const shares = exact.map(Math.floor);
  let left = total - shares.reduce((a, b) => a + b, 0);
  const byLoss = exact.map((e, i) => ({ i, loss: e - Math.floor(e) })).sort((a, b) => b.loss - a.loss || a.i - b.i);
  for (const { i } of byLoss) {
    if (left <= 0) break;
    if ((weights[i] as number) > 0) {
      shares[i] = (shares[i] as number) + 1;
      left--;
    }
  }
  return shares;
}

/**
 * What `part` of `of` units is worth of `total` cents, cumulatively: the worth of the first `part` units. Returning a
 * line a unit at a time gives back shareOf(…, k) − shareOf(…, k − 1) each time, which adds up to the whole exactly.
 */
export const shareOf = (total: number, of: number, part: number): number => (of <= 0 ? 0 : Math.round((total * part) / of));

export const problem = (code: string, message: string, status = 422): MarketProblem => ({ code, message, status });
