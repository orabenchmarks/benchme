/**
 * How the pages write money, dates and counts. Dates are read as the calendar days they are ("2027-03-08"), in UTC,
 * so no reader's time zone moves one; nothing here asks the wall clock what day it is.
 */

/** "$1,234.50"; whole dollars drop the cents ("$148") unless `cents` asks for them. */
export function money(amount: number, opts: { cents?: boolean } = {}): string {
  const whole = Math.abs(amount * 100 - Math.round(amount) * 100) < 0.5;
  const digits = opts.cents ?? !whole ? 2 : 0;
  const text = Math.abs(amount).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${amount < 0 ? "−" : ""}$${text}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

const parts = (iso: string): { y: number; m: number; d: number; dow: number } | null => {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(t)) return null;
  const date = new Date(t);
  return { y: date.getUTCFullYear(), m: date.getUTCMonth(), d: date.getUTCDate(), dow: date.getUTCDay() };
};

/** "8 March 2027" (long), "Mon 8 Mar" (short), "Mon 8 Mar 2027" (full). Anything that is not a date comes back as it was. */
export function date(iso: string, style: "long" | "short" | "full" = "long"): string {
  const p = parts(iso);
  if (!p) return iso;
  const month = MONTHS[p.m] as string;
  if (style === "long") return `${p.d} ${month} ${p.y}`;
  const short = `${DAYS[p.dow]} ${p.d} ${month.slice(0, 3)}`;
  return style === "short" ? short : `${short} ${p.y}`;
}

/** "8 – 10 March 2027", "30 March – 2 April 2027": two dates as one phrase, the shared parts said once. */
export function dateRange(from: string, to: string): string {
  const a = parts(from);
  const b = parts(to);
  if (!a || !b) return `${from} – ${to}`;
  if (a.y === b.y && a.m === b.m) return `${a.d} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  if (a.y === b.y) return `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  return `${date(from)} – ${date(to)}`;
}

/** "1 night", "3 nights". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "a, b and c". */
export const list = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
