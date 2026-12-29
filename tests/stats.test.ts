/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { isSameOriginVisit, labelForMonth, monthKey, readCount } from '../src/lib/stats-format'
import { utcDaysAgoStart } from '../src/lib/goatcounter'

describe('monthKey', () => {
  test('formats a UTC date as YYYY-MM', () => {
    expect(monthKey(Date.UTC(2026, 11, 23))).toBe('2026-12')
  })

  test('uses UTC at month boundaries', () => {
    expect(monthKey(Date.UTC(2026, 0, 31, 23, 59, 59))).toBe('2026-01')
    expect(monthKey(Date.UTC(2026, 1, 1, 0, 0, 0))).toBe('2026-02')
  })
})

describe('labelForMonth', () => {
  test('returns a human month and year', () => {
    expect(labelForMonth('2026-12')).toBe('December 2026')
  })

  test('keeps the input when the month is invalid', () => {
    // Date parsing can fail or produce "Invalid Date"; either way the
    // function must not throw and must return a string.
    expect(() => labelForMonth('not-a-month')).not.toThrow()
    expect(typeof labelForMonth('not-a-month')).toBe('string')
  })
})

describe('readCount', () => {
  test('accepts non-negative numbers and numeric strings', () => {
    expect(readCount(12)).toBe(12)
    expect(readCount('7')).toBe(7)
  })

  test('coerces missing, bad and negative values to zero', () => {
    expect(readCount(null)).toBe(0)
    expect(readCount(undefined)).toBe(0)
    expect(readCount(-3)).toBe(0)
    expect(readCount('abc')).toBe(0)
  })
})

describe('isSameOriginVisit', () => {
  test('allows pings whose Origin matches Host, X-Forwarded-Host, or request URL', () => {
    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          origin: 'https://neutralwire.org',
          'sec-fetch-site': 'same-origin',
        }),
      }),
    ).toBe(true)

    expect(
      isSameOriginVisit({
        headers: {
          'x-forwarded-host': 'www.neutralwire.org, edge.local',
          origin: 'https://neutralwire.org',
        },
      }),
    ).toBe(true)

    expect(
      isSameOriginVisit({
        url: 'http://localhost:3000/api/stats',
        headers: new Headers({ origin: 'http://localhost:3000' }),
      }),
    ).toBe(true)
  })

  test('falls back to matching Referer when Origin is omitted', () => {
    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          referer: 'https://neutralwire.org/stats',
        }),
      }),
    ).toBe(true)
  })

  test('rejects missing origin/referer, cross-site origins, and non-same-site fetches', () => {
    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        }),
      }),
    ).toBe(false)

    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          origin: 'https://example.com',
          referer: 'https://neutralwire.org/',
        }),
      }),
    ).toBe(false)

    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          origin: 'null',
        }),
      }),
    ).toBe(false)

    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          origin: 'https://neutralwire.org',
          'sec-fetch-site': 'cross-site',
        }),
      }),
    ).toBe(false)

    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          origin: 'https://neutralwire.org',
          'sec-fetch-site': 'none',
        }),
      }),
    ).toBe(false)

    expect(
      isSameOriginVisit({
        headers: new Headers({
          host: 'neutralwire.org',
          referer: 'https://evil.example/page',
        }),
      }),
    ).toBe(false)

    expect(isSameOriginVisit({})).toBe(false)
  })
})


describe('last 7 days visit window', () => {
  test('starts six days before today in UTC so the range has seven days', () => {
    expect(utcDaysAgoStart(new Date('2026-12-29T23:30:00Z'), 7)).toBe('2026-12-23')
    expect(utcDaysAgoStart(new Date('2027-01-02T00:00:00Z'), 7)).toBe('2026-12-27')
  })

  test('/stats counter fetches the last 7 days and shows the card', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'stats-counter.tsx'),
      'utf8',
    )
    expect(source).toContain('utcDaysAgoStart(now, 7)')
    expect(source).toContain('Last 7 days')
    expect(source).toContain('visits in the last 7 days (UTC)')
  })
})
