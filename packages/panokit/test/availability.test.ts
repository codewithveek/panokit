import { describe, expect, it } from 'vitest';
import { addDays, dateRange, formatMoney, isDate, nights, today } from '../src/availability/dates';

describe('availability dates', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-12-24', 2)).toBe('2026-12-26');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts nights', () => {
    expect(nights('2026-12-24', '2026-12-26')).toBe(2);
    expect(nights('2026-12-31', '2027-01-03')).toBe(3);
  });

  it('checks the date format', () => {
    expect(isDate('2026-12-24')).toBe(true);
    expect(isDate('2026-02-30')).toBe(false);
    expect(isDate('24/12/2026')).toBe(false);
    expect(isDate(20261224)).toBe(false);
  });

  it('gives today in the hotel time zone, not the browser one', () => {
    // 23:30 UTC on 31 December is already 1 January in Lagos (UTC+1).
    const now = new Date(Date.UTC(2026, 11, 31, 23, 30));
    expect(today('Africa/Lagos', now)).toBe('2027-01-01');
    expect(today('America/New_York', now)).toBe('2026-12-31');
    expect(today('UTC', now)).toBe('2026-12-31');
  });

  it('gives today in Lagos, Los Angeles and Kiritimati (UTC+1, UTC-8/-7, UTC+14)', () => {
    // One instant, three calendar dates.
    const now = new Date(Date.UTC(2026, 6, 15, 10, 30));
    expect(today('Africa/Lagos', now)).toBe('2026-07-15');
    expect(today('America/Los_Angeles', now)).toBe('2026-07-15');
    expect(today('Pacific/Kiritimati', now)).toBe('2026-07-16');
    const late = new Date(Date.UTC(2026, 6, 15, 5, 0));
    expect(today('America/Los_Angeles', late)).toBe('2026-07-14');
    expect(today('Pacific/Kiritimati', late)).toBe('2026-07-15');
    // The spring change in Los Angeles: 2:00 PST becomes 3:00 PDT on 8 March 2026.
    expect(today('America/Los_Angeles', new Date(Date.UTC(2026, 2, 9, 6, 59)))).toBe('2026-03-08');
    expect(today('America/Los_Angeles', new Date(Date.UTC(2026, 2, 9, 7, 0)))).toBe('2026-03-09');
    // The earliest check-out is the day after; date maths never depends on the time zone.
    for (const tz of ['Africa/Lagos', 'America/Los_Angeles', 'Pacific/Kiritimati'])
      expect(nights(today(tz, now), addDays(today(tz, now), 1))).toBe(1);
  });

  it('formats a date range in the language', () => {
    expect(dateRange('en-GB', '2026-12-24', '2026-12-26')).toMatch(/^24\s?–\s?26 Dec$/);
    expect(dateRange('fr', '2026-12-30', '2027-01-02')).toMatch(
      /^30\sdéc\.?\s2026\s?–\s?2\sjanv\.?\s2027$/,
    );
  });

  it('formats money from minor units', () => {
    expect(formatMoney('en', { amountMinor: 18500000, currency: 'NGN' })).toBe('₦185,000');
    expect(formatMoney('en', { amountMinor: 18550, currency: 'USD' })).toBe('$185.50');
    expect(formatMoney('fr', { amountMinor: 12000, currency: 'EUR' })).toMatch(/^120\s€$/);
    // Yen has no minor unit.
    expect(formatMoney('en', { amountMinor: 18000, currency: 'JPY' })).toBe('¥18,000');
  });
});
