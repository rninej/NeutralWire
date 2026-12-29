/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { isBlockedStaticApiRequest } from '../src/lib/client-call-gate'

describe('static host API fetch shim', () => {
  test('blocks dead write and read API endpoints on the static host', () => {
    expect(isBlockedStaticApiRequest('/api/engagement', 'POST', true)).toBe(true)
    expect(isBlockedStaticApiRequest('/api/session', 'POST', true)).toBe(true)
    expect(isBlockedStaticApiRequest('/api/referral/track', 'POST', true)).toBe(true)
    expect(isBlockedStaticApiRequest('/api/interest/track', 'POST', true)).toBe(true)
    expect(isBlockedStaticApiRequest('/api/interest/profile?deviceId=x', 'GET', true)).toBe(true)
    expect(isBlockedStaticApiRequest('/api/ask-ai', 'POST', true)).toBe(true)
  })

  test('keeps the real static read endpoints and non-static hosts working', () => {
    expect(isBlockedStaticApiRequest('/api/news?category=top', 'GET', true)).toBe(false)
    expect(isBlockedStaticApiRequest('/api/flags', 'GET', true)).toBe(false)
    expect(isBlockedStaticApiRequest('/api/v1/feed', 'GET', true)).toBe(false)
    expect(isBlockedStaticApiRequest('/api/engagement', 'POST', false)).toBe(false)
    expect(isBlockedStaticApiRequest('/data/stories/a1.json', 'GET', true)).toBe(false)
    expect(isBlockedStaticApiRequest('https://example.com/api/engagement', 'POST', true)).toBe(false)
  })
})
