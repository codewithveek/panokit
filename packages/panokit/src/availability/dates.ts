/**
 * Calendar dates as 'YYYY-MM-DD' strings. Arithmetic runs on UTC midnights, so no local
 * time zone can shift a day.
 */

const DAY = 864e5;

/** Days since 1970-01-01 of a 'YYYY-MM-DD' date. */
const days = (d: string): number =>
  Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;

/** A date `n` days after `d`. */
export const addDays = (d: string, n: number): string =>
  new Date((days(d) + n) * DAY).toISOString().slice(0, 10);

/** Nights between check-in and check-out. */
export const nights = (checkIn: string, checkOut: string): number => days(checkOut) - days(checkIn);

/** True for a well-formed 'YYYY-MM-DD' string. */
export const isDate = (d: unknown): d is string =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && addDays(d, 0) === d;

/** Today in a time zone, such as the hotel's 'Africa/Lagos'. */
export function today(timeZone?: string, now = new Date()): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** A short date range in the viewer's language, such as "24–26 Dec". */
export function dateRange(lang: string, checkIn: string, checkOut: string): string {
  const f = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return f.formatRange(days(checkIn) * DAY, days(checkOut) * DAY);
}

export interface Money {
  /** Integer minor units: 18500000 NGN is ₦185,000.00. */
  amountMinor: number;
  currency: string;
}

/** Formats money in the viewer's language, without decimals when they are zero. */
export function formatMoney(lang: string, m: Money): string {
  const o: Intl.NumberFormatOptions = {
    style: 'currency',
    currency: m.currency,
    currencyDisplay: 'narrowSymbol',
  };
  const digits = new Intl.NumberFormat(lang, o).resolvedOptions().maximumFractionDigits ?? 2;
  const amount = m.amountMinor / 10 ** digits;
  if (Number.isInteger(amount)) o.minimumFractionDigits = o.maximumFractionDigits = 0;
  return new Intl.NumberFormat(lang, o).format(amount);
}
