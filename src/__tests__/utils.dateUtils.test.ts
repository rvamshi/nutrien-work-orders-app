/** @jest-environment node */
import { formatDisplayDate, timeAgo, addSeconds, isAfter, now } from '../utils/dateUtils';

describe('now()', () => {
  it('returns a valid ISO string', () => {
    const result = now();
    expect(() => new Date(result)).not.toThrow();
    expect(new Date(result).toISOString()).toBe(result);
  });
});

describe('formatDisplayDate()', () => {
  it('returns "—" for null', () => {
    expect(formatDisplayDate(null)).toBe('—');
  });

  it('returns "—" for undefined', () => {
    expect(formatDisplayDate(undefined)).toBe('—');
  });

  it('returns "—" for empty string', () => {
    expect(formatDisplayDate('')).toBe('—');
  });

  it('formats a valid ISO string without throwing', () => {
    const result = formatDisplayDate('2026-01-15T09:30:00.000Z');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
    expect(result).not.toBe('—');
  });
});

describe('timeAgo()', () => {
  it('returns "—" for null', () => {
    expect(timeAgo(null)).toBe('—');
  });

  it('returns "—" for undefined', () => {
    expect(timeAgo(undefined)).toBe('—');
  });

  it('returns "just now" for < 1 min ago', () => {
    const ts = new Date(Date.now() - 30_000).toISOString();
    expect(timeAgo(ts)).toBe('just now');
  });

  it('returns minutes for < 60 min ago', () => {
    const ts = new Date(Date.now() - 5 * 60_000).toISOString();
    expect(timeAgo(ts)).toBe('5m ago');
  });

  it('returns hours for < 24 h ago', () => {
    const ts = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
    expect(timeAgo(ts)).toBe('3h ago');
  });

  it('returns days for >= 24 h ago', () => {
    const ts = new Date(Date.now() - 2 * 24 * 60 * 60_000).toISOString();
    expect(timeAgo(ts)).toBe('2d ago');
  });
});

describe('addSeconds()', () => {
  it('adds seconds to an ISO string', () => {
    const base = '2026-01-01T00:00:00.000Z';
    const result = addSeconds(base, 60);
    expect(result).toBe('2026-01-01T00:01:00.000Z');
  });

  it('adds fractional seconds correctly', () => {
    const base = '2026-01-01T00:00:00.000Z';
    const result = addSeconds(base, 0.5);
    expect(result).toBe('2026-01-01T00:00:00.500Z');
  });
});

describe('isAfter()', () => {
  it('returns true when a is after b', () => {
    expect(isAfter('2026-02-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')).toBe(true);
  });

  it('returns false when a is before b', () => {
    expect(isAfter('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')).toBe(false);
  });

  it('returns false when a equals b', () => {
    const ts = '2026-01-15T00:00:00.000Z';
    expect(isAfter(ts, ts)).toBe(false);
  });
});
