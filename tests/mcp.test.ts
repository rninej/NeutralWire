/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import { createClient, NeutralWireError } from '../mcp/lib/client.mjs'
import {
  BIAS_NOTE,
  METHOD_URL,
  TOOL_DEFINITIONS,
  blindspots,
  callTool,
  compareCoverage,
  findStory,
  outletBias,
} from '../mcp/lib/tools.mjs'
import { createRpcHandler } from '../mcp/server.mjs'

const DAY1 = Date.UTC(2026, 11, 28, 12, 0, 0)
const DAY2 = Date.UTC(2026, 11, 27, 12, 0, 0)

const openData = {
  outletCount: 4,
  storyCount: 4,
  snapshotUpdatedAt: '2026-12-28T13:00:00.000Z',
  outlets: [
    { id: 'guardian', name: 'The Guardian', rating: 'left', homepage: 'https://www.theguardian.com', country: 'UK' },
    { id: 'bbc', name: 'BBC News', rating: 'center', homepage: 'https://www.bbc.com/news', country: 'UK' },
    { id: 'huffpost', name: 'HuffPost', rating: 'left', homepage: 'https://www.huffpost.com', country: 'US' },
    { id: 'dailymail', name: 'Daily Mail', rating: 'right', homepage: 'https://www.dailymail.co.uk', country: 'UK' },
  ],
  stories: [
    {
      id: 's-left',
      title: 'Senate passes new climate bill',
      url: 'https://neutralwire.org/story/s-left',
      latestSeen: DAY1,
      outletCount: 2,
      counts: { left: 2, center: 0, right: 0 },
      outlets: [],
    },
    {
      id: 's-balanced',
      title: 'Climate summit opens in Geneva',
      url: 'https://neutralwire.org/story/s-balanced',
      latestSeen: DAY2,
      outletCount: 3,
      counts: { left: 1, center: 1, right: 1 },
      outlets: [],
    },
    {
      id: 's-right',
      title: 'Border security report released',
      url: 'https://neutralwire.org/story/s-right',
      latestSeen: DAY1,
      outletCount: 2,
      counts: { left: 0, center: 0, right: 2 },
      outlets: [],
    },
    {
      id: 's-single',
      title: 'Local team wins the cup',
      url: 'https://neutralwire.org/story/s-single',
      latestSeen: DAY1,
      outletCount: 1,
      counts: { left: 1, center: 0, right: 0 },
      outlets: [],
    },
  ],
}

const storyData: Record<string, any> = {
  's-left': {
    topic: {
      topicId: 's-left',
      title: 'Senate passes new climate bill',
      summary: 'The Senate passed a climate bill after a late vote.',
      firstSeen: DAY1 - 3600_000,
      latestSeen: DAY1,
      articles: [
        {
          sourceId: 'guardian',
          sourceName: 'The Guardian',
          leaning: 'left',
          title: 'Senate passes climate bill',
          link: 'https://guardian.example/climate',
          category: 'politics',
        },
        {
          sourceId: 'huffpost',
          sourceName: 'HuffPost',
          leaning: 'left',
          title: 'Climate bill clears the Senate',
          link: 'https://huffpost.example/climate',
          category: 'politics',
        },
      ],
    },
    storedSummary: null,
  },
  's-balanced': {
    topic: {
      topicId: 's-balanced',
      title: 'Climate summit opens in Geneva',
      summary: 'World leaders meet for a two-week climate summit.',
      firstSeen: DAY2 - 7200_000,
      latestSeen: DAY2,
      articles: [
        {
          sourceId: 'guardian',
          sourceName: 'The Guardian',
          leaning: 'left',
          title: 'Geneva climate summit begins',
          link: 'https://guardian.example/summit',
          category: 'world',
        },
        {
          sourceId: 'bbc',
          sourceName: 'BBC News',
          leaning: 'center',
          title: 'Leaders gather for climate talks',
          link: 'https://bbc.example/summit',
          category: 'world',
        },
        {
          sourceId: 'dailymail',
          sourceName: 'Daily Mail',
          leaning: 'right',
          title: 'Climate summit opens with few pledges',
          link: 'https://dailymail.example/summit',
          category: 'world',
        },
      ],
    },
  },
  's-right': {
    topic: {
      topicId: 's-right',
      title: 'Border security report released',
      summary: 'A report on border security was published.',
      firstSeen: DAY1 - 1800_000,
      latestSeen: DAY1,
      articles: [
        {
          sourceId: 'dailymail',
          sourceName: 'Daily Mail',
          leaning: 'right',
          title: 'Border report backs new checks',
          link: 'https://dailymail.example/border',
          category: 'top',
        },
        {
          sourceId: 'unknown-outlet',
          sourceName: 'Unlisted Paper',
          leaning: 'right',
          title: 'Border security findings published',
          link: 'https://unlisted.example/border',
          category: 'top',
        },
      ],
    },
  },
}

const outletSlugs = {
  byId: {
    guardian: 'the-guardian',
    bbc: 'bbc-news',
    huffpost: 'huffpost',
    dailymail: 'daily-mail',
  },
  byName: {
    'the guardian': 'the-guardian',
    'bbc news': 'bbc-news',
  },
}

function mockClient(overrides: Record<string, any> = {}) {
  return {
    baseUrl: 'https://neutralwire.org',
    getOpenData: async () => openData,
    getStory: async (id: string) => storyData[id] ?? null,
    getOutletSlugs: async () => outletSlugs,
    ...overrides,
  }
}

function expectDisclaimer(result: any) {
  expect(result.biasNote).toBe(BIAS_NOTE)
  expect(result.biasNote).toContain("NeutralWire's own ratings")
  expect(result.methodUrl).toBe(METHOD_URL)
}

describe('NeutralWire MCP tools', () => {
  test('lists the four tools with schemas and the bias note', () => {
    expect(TOOL_DEFINITIONS.map((tool: any) => tool.name)).toEqual([
      'find_story',
      'compare_coverage',
      'outlet_bias',
      'blindspots',
    ])
    for (const tool of TOOL_DEFINITIONS as any[]) {
      expect(tool.inputSchema.type).toBe('object')
      expect(tool.description).toContain('https://neutralwire.org/method/')
    }
  })

  test('find_story returns title, summary, dates, topic, outlet count and link', async () => {
    const result: any = await findStory(mockClient(), { query: 'climate' })
    expect(result.error).toBeUndefined()
    expect(result.matched).toBe(2)
    expect(result.count).toBe(2)
    const first = result.results.find((story: any) => story.id === 's-left')
    expect(first).toBeDefined()
    expect(first.title).toBe('Senate passes new climate bill')
    expect(first.summary).toBe('The Senate passed a climate bill after a late vote.')
    expect(first.topic).toBe('politics')
    expect(first.dates).toEqual({
      firstSeen: new Date(DAY1 - 3600_000).toISOString(),
      latestSeen: new Date(DAY1).toISOString(),
      date: '2026-12-28',
    })
    expect(first.outletCount).toBe(2)
    expect(first.counts).toEqual({ left: 2, centre: 0, right: 0 })
    expect(first.url).toBe('https://neutralwire.org/story/s-left')
    expectDisclaimer(result)
  })

  test('find_story filters by date and handles no matches and bad dates', async () => {
    const dated: any = await findStory(mockClient(), { date: '2026-12-27' })
    expect(dated.matched).toBe(1)
    expect(dated.results[0].id).toBe('s-balanced')

    const none: any = await findStory(mockClient(), { query: 'zzzz-no-match' })
    expect(none.error).toBeUndefined()
    expect(none.matched).toBe(0)
    expect(none.results).toEqual([])

    const bad: any = await findStory(mockClient(), { date: '2026-02-30' })
    expect(bad.error).toContain('not a real calendar date')
    expectDisclaimer(bad)

    const malformed: any = await findStory(mockClient(), { date: 'yesterday' })
    expect(malformed.error).toContain('YYYY-MM-DD')
  })

  test('find_story still returns rows when a story detail file fails', async () => {
    const result: any = await findStory(
      mockClient({ getStory: async () => { throw new Error('detail down') } }),
      { query: 'border' },
    )
    expect(result.matched).toBe(1)
    expect(result.results[0].id).toBe('s-right')
    expect(result.results[0].summary).toBeNull()
    expect(result.results[0].topic).toBeNull()
  })

  test('compare_coverage accepts a story id or URL and groups outlets by side', async () => {
    const byId: any = await compareCoverage(mockClient(), { story: 's-balanced' })
    expect(byId.error).toBeUndefined()
    expect(byId.story.title).toBe('Climate summit opens in Geneva')
    expect(byId.story.summary).toBe('World leaders meet for a two-week climate summit.')
    expect(byId.story.url).toBe('https://neutralwire.org/story/s-balanced')
    expect(byId.leanGroups.left.outlets[0]).toMatchObject({
      name: 'The Guardian',
      leaning: 'left',
      headline: 'Geneva climate summit begins',
      articleUrl: 'https://guardian.example/summit',
    })
    expect(byId.leanGroups.centre.outlets[0]).toMatchObject({
      name: 'BBC News',
      leaning: 'centre',
      headline: 'Leaders gather for climate talks',
    })
    expect(byId.leanGroups.right.outlets[0]).toMatchObject({
      name: 'Daily Mail',
      leaning: 'right',
      headline: 'Climate summit opens with few pledges',
    })
    expect(byId.counts).toEqual({ left: 1, centre: 1, right: 1 })
    expect(byId.shares).toEqual({ left: 34, centre: 33, right: 33 })
    expect(byId.outlets).toHaveLength(3)
    expectDisclaimer(byId)

    const byUrl: any = await compareCoverage(mockClient(), {
      story: 'https://neutralwire.org/story/s-left/',
    })
    expect(byUrl.story.id).toBe('s-left')
    expect(byUrl.leanGroups.left.count).toBe(2)
    expect(byUrl.leanGroups.centre.count).toBe(0)
    expect(byUrl.leanGroups.right.count).toBe(0)
    expect(byUrl.leanGroups.left.outlets.map((o: any) => o.headline)).toEqual([
      'Senate passes climate bill',
      'Climate bill clears the Senate',
    ])
    expect(byUrl.shares).toEqual({ left: 100, centre: 0, right: 0 })
  })

  test('compare_coverage returns clear errors for unknown ids and bad input', async () => {
    const unknown: any = await compareCoverage(mockClient(), { story: 'missing-id' })
    expect(unknown.error).toContain('Unknown story id "missing-id"')
    expect(unknown.hint).toContain('find_story')
    expectDisclaimer(unknown)

    const empty: any = await compareCoverage(mockClient(), {})
    expect(empty.error).toContain('Give a NeutralWire story id')

    const bad: any = await compareCoverage(mockClient(), { story: '../etc/passwd' })
    expect(bad.error).toContain('not a NeutralWire story id')
  })

  test('outlet_bias works by name, id and slug and returns the outlet page link', async () => {
    const byName: any = await outletBias(mockClient(), { outlet: 'BBC News' })
    expect(byName.error).toBeUndefined()
    expect(byName.outlet).toEqual({
      id: 'bbc',
      name: 'BBC News',
      leaning: 'centre',
      country: 'UK',
      homepage: 'https://www.bbc.com/news',
      url: 'https://neutralwire.org/outlet/bbc-news',
    })
    expectDisclaimer(byName)

    const bySlug: any = await outletBias(mockClient(), { outlet: 'bbc-news' })
    expect(bySlug.outlet.name).toBe('BBC News')
    expect(bySlug.outlet.url).toBe('https://neutralwire.org/outlet/bbc-news')

    const byId: any = await outletBias(mockClient(), { outlet: 'guardian' })
    expect(byId.outlet.name).toBe('The Guardian')
    expect(byId.outlet.leaning).toBe('left')
    expect(byId.matchedBy).toBe('exact')

    const byFuzzy: any = await outletBias(mockClient(), { outlet: 'Huff' })
    expect(byFuzzy.outlet.name).toBe('HuffPost')
    expect(byFuzzy.outlet.leaning).toBe('left')
    expect(byFuzzy.matchedBy).toBe('partial')
  })

  test('outlet_bias returns clear errors for unknown and ambiguous names', async () => {
    const unknown: any = await outletBias(mockClient(), { outlet: 'No Such Paper' })
    expect(unknown.error).toContain('Unknown outlet "No Such Paper"')
    expect(unknown.hint).toContain('https://neutralwire.org/outlets/')
    expectDisclaimer(unknown)

    const empty: any = await outletBias(mockClient(), {})
    expect(empty.error).toContain('Give an outlet name or slug')

    const ambiguous: any = await outletBias(
      mockClient({
        getOpenData: async () => ({
          ...openData,
          outlets: [
            { id: 'mail-uk', name: 'Daily Mail UK', rating: 'right', country: 'UK' },
            { id: 'mail-us', name: 'Daily Mail US', rating: 'right', country: 'US' },
          ],
        }),
      }),
      { outlet: 'daily mail' },
    )
    expect(ambiguous.error).toContain('matches more than one outlet')
    expect(ambiguous.candidates).toHaveLength(2)
  })

  test('blindspots finds one-sided stories with the 80% rule and ignores small stories', async () => {
    const all: any = await blindspots(mockClient(), {})
    expect(all.error).toBeUndefined()
    expect(all.matched).toBe(2)
    expect(all.results.map((story: any) => story.id).sort()).toEqual(['s-left', 's-right'])
    expect(all.results.some((story: any) => story.id === 's-single')).toBe(false)
    expect(all.results.some((story: any) => story.id === 's-balanced')).toBe(false)
    for (const story of all.results) {
      expect(story.url).toStartWith('https://neutralwire.org/story/')
      expect(['left', 'right']).toContain(story.dominantSide)
      expect(story.littleCoverageSharePercent).toBe(0)
    }
    const left = all.results.find((story: any) => story.id === 's-left')
    expect(left.dominantSide).toBe('left')
    expect(left.littleCoverageSide).toBe('right')
    expectDisclaimer(all)
  })

  test('blindspots filters by topic, date and side and rejects bad input', async () => {
    const topic: any = await blindspots(mockClient(), { topic: 'climate' })
    expect(topic.matched).toBe(1)
    expect(topic.results[0].id).toBe('s-left')

    const dated: any = await blindspots(mockClient(), { date: '2026-12-28', side: 'right' })
    expect(dated.matched).toBe(1)
    expect(dated.results[0].id).toBe('s-right')

    const none: any = await blindspots(mockClient(), { date: '2026-12-27' })
    expect(none.error).toBeUndefined()
    expect(none.matched).toBe(0)
    expect(none.results).toEqual([])

    const badSide: any = await blindspots(mockClient(), { side: 'centre' })
    expect(badSide.error).toContain('"left" or "right"')
    expectDisclaimer(badSide)
  })

  test('callTool returns a clear error for unknown tools and unexpected failures', async () => {
    const unknown: any = await callTool(mockClient(), 'nope', {})
    expect(unknown.error).toContain('Unknown tool "nope"')
    expect(unknown.hint).toContain('find_story')

    const broken: any = await callTool(
      {
        getOpenData: async () => {
          throw new Error('boom')
        },
        getStory: async () => null,
        getOutletSlugs: async () => null,
      },
      'find_story',
      {},
    )
    expect(broken.error).toContain('boom')
    expectDisclaimer(broken)
  })
})

describe('NeutralWire MCP HTTP client', () => {
  test('fetches static JSON, caches it and handles 404 stories', async () => {
    const calls: string[] = []
    const fetchImpl = async (url: string) => {
      calls.push(String(url))
      if (String(url).endsWith('/data/open-data.json')) {
        return { ok: true, status: 200, json: async () => openData }
      }
      if (String(url).endsWith('/data/stories/s-left.json')) {
        return { ok: true, status: 200, json: async () => storyData['s-left'] }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    }
    const client = createClient({ baseUrl: 'https://example.test/', fetchImpl: fetchImpl as any })
    const first = await client.getOpenData()
    const second = await client.getOpenData()
    expect(first).toEqual(openData)
    expect(second).toEqual(openData)
    expect(calls.filter((url) => url.endsWith('/data/open-data.json'))).toHaveLength(1)
    expect(calls[0]).toBe('https://example.test/data/open-data.json')
    const story = await client.getStory('s-left')
    expect(story.topic.title).toBe('Senate passes new climate bill')
    expect(await client.getStory('missing')).toBeNull()
  })

  test('turns network failures and HTTP errors into clear messages', async () => {
    const offline = createClient({
      fetchImpl: (async () => {
        throw new TypeError('fetch failed')
      }) as any,
    })
    const offlineResult: any = await findStory(offline, { query: 'climate' })
    expect(offlineResult.error).toContain('Could not reach https://neutralwire.org/data/open-data.json')
    expect(offlineResult.error).toContain('fetch failed')
    expect(offlineResult.hint).toContain('network connection')
    expectDisclaimer(offlineResult)

    const httpError = createClient({
      fetchImpl: (async () => ({ ok: false, status: 503, json: async () => ({}) })) as any,
    })
    const httpResult: any = await outletBias(httpError, { outlet: 'BBC News' })
    expect(httpResult.error).toContain('HTTP 503')
    expectDisclaimer(httpResult)
  })

  test('NeutralWireError keeps its code and status', () => {
    const err = new NeutralWireError('bad response', 'http', 500)
    expect(err.name).toBe('NeutralWireError')
    expect(err.code).toBe('http')
    expect(err.status).toBe(500)
  })
})

describe('NeutralWire MCP JSON-RPC server', () => {
  test('handles initialize, ping, tools/list and tools/call', async () => {
    const handler = createRpcHandler({ client: mockClient() })
    const init: any = await handler.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
    })
    expect(init.result.protocolVersion).toBe('2024-11-05')
    expect(init.result.capabilities.tools).toEqual({})
    expect(init.result.serverInfo.name).toBe('neutralwire-mcp')

    expect(await handler.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()

    const ping: any = await handler.handleMessage({ jsonrpc: '2.0', id: 2, method: 'ping' })
    expect(ping.result).toEqual({})

    const list: any = await handler.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    expect(list.result.tools).toHaveLength(4)

    const call: any = await handler.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'outlet_bias', arguments: { outlet: 'bbc-news' } },
    })
    expect(call.result.isError).toBe(false)
    const parsed = JSON.parse(call.result.content[0].text)
    expect(parsed.outlet.name).toBe('BBC News')
    expect(parsed.outlet.leaning).toBe('centre')
    expect(parsed.methodUrl).toBe(METHOD_URL)

    const badCall: any = await handler.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'compare_coverage', arguments: { story: 'taken' } },
    })
    expect(badCall.result.isError).toBe(true)
    expect(JSON.parse(badCall.result.content[0].text).error).toContain('Unknown story id')

    const unknownMethod: any = await handler.handleMessage({
      jsonrpc: '2.0',
      id: 6,
      method: 'resources/list',
    })
    expect(unknownMethod.error.code).toBe(-32601)

    const invalid: any = await handler.handleMessage({ hello: 'world' } as any)
    expect(invalid.error.code).toBe(-32600)
  })

  test('runs as a stdio server against a local HTTP mirror', async () => {
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json')
      if (req.url === '/data/open-data.json') {
        res.end(JSON.stringify(openData))
      } else if (req.url === '/data/stories/s-left.json') {
        res.end(JSON.stringify(storyData['s-left']))
      } else if (req.url === '/data/outlet-slugs.json') {
        res.end(JSON.stringify(outletSlugs))
      } else if (req.url === '/data/stories/missing.json') {
        res.statusCode = 404
        res.end('{}')
      } else {
        res.statusCode = 404
        res.end('{}')
      }
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as { port: number }
    const serverPath = path.join(import.meta.dir, '..', 'mcp', 'server.mjs')
    const child = spawn(process.env.NODE_BIN || 'node', [serverPath], {
      env: { ...process.env, NEUTRALWIRE_BASE_URL: `http://127.0.0.1:${address.port}` },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })

    const send = (message: unknown) => child.stdin.write(`${JSON.stringify(message)}\n`)
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })
    send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'find_story', arguments: { query: 'Senate', limit: 1 } },
    })
    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'compare_coverage', arguments: { story: 'missing' } },
    })
    child.stdin.end()

    const exitCode: number = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error(`stdio server timed out. stderr: ${stderr}`))
      }, 10_000)
      child.on('error', reject)
      child.on('close', (code) => {
        clearTimeout(timer)
        resolve(code ?? -1)
      })
    })
    server.close()
    expect(exitCode).toBe(0)
    const responses = stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    expect(responses).toHaveLength(3)
    const byId = new Map(responses.map((response) => [response.id, response]))
    expect(byId.get(1).result.serverInfo.name).toBe('neutralwire-mcp')
    expect(byId.get(2).result.isError).toBe(false)
    const found = JSON.parse(byId.get(2).result.content[0].text)
    expect(found.results[0].title).toBe('Senate passes new climate bill')
    expect(found.results[0].url).toBe('https://neutralwire.org/story/s-left')
    expect(byId.get(3).result.isError).toBe(true)
    expect(stderr).toBe('')
  }, 15_000)
})
