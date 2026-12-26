import { describe, expect, test } from 'bun:test';
import { labelForMonth, monthKey, readCount } from '../stats-format';

describe('monthKey', () => {
  test('returns the UTC YYYY-MM key', () => {
    expect(monthKey(Date.UTC(2026, 11, 26))).toBe('2026-12');
    expect(monthKey(Date.UTC(2026, 0, 1))).toBe('2026-01');
  });
});

describe('labelForMonth', () => {
  test('formats a month key as a human label', () => {
    expect(labelForMonth('2026-12')).toBe('December 2026');
  });

  test('returns bad input as-is', () => {
    expect(labelForMonth('not-a-month')).toBe('not-a-month');
  });
});

describe('readCount', () => {
  test('floors positive numbers', () => {
    expect(readCount(12.9)).toBe(12);
    expect(readCount('7')).toBe(7);
  });

  test('coerces invalid or non-positive values to 0', () => {
    expect(readCount(-3)).toBe(0);
    expect(readCount('nope')).toBe(0);
    expect(readCount(undefined)).toBe(0);
  });
});
