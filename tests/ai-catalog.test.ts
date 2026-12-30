/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const CATALOG_PATH = path.join(ROOT, 'public', '.well-known', 'ai-catalog.json')
const OUT_CATALOG_PATH = path.join(ROOT, 'out', '.well-known', 'ai-catalog.json')

function readCatalog() {
  return JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'))
}

describe('AI Catalog for PulseMCP', () => {
  test('public/.well-known/ai-catalog.json is valid AI Catalog JSON', () => {
    const catalog = readCatalog()
    expect(catalog.specVersion).toBe('1.0')
    expect(catalog.host).toEqual({
      displayName: 'NeutralWire',
      identifier: 'https://neutralwire.org',
      documentationUrl: 'https://neutralwire.org/method/',
    })
    expect(Array.isArray(catalog.entries)).toBe(true)
    expect(catalog.entries).toHaveLength(1)

    const entry = catalog.entries[0]
    expect(entry.identifier).toBe('urn:air:neutralwire.org:neutralwire:mcp')
    expect(entry.displayName).toBe('NeutralWire')
    expect(typeof entry.description).toBe('string')
    expect(entry.description.length).toBeGreaterThan(0)
    expect(entry.description).not.toContain('\n')
    expect(entry.description).toContain('https://neutralwire.org/method/')
    expect(entry.type).toBe('application/mcp-server+json')
    expect(entry.version).toBe('0.1.0')
    expect(entry.publisher).toEqual({
      identifier: 'https://neutralwire.org',
      displayName: 'NeutralWire',
    })
    expect(entry.extensions['https://ai-catalog.org/extensions/metadata']).toMatchObject({
      methodologyUrl: 'https://neutralwire.org/method/',
      repositoryUrl: 'https://github.com/rninej/NeutralWire',
    })

    // An entry must have exactly one of url or data.
    expect(entry.data).toBeDefined()
    expect(entry.url).toBeUndefined()
  })

  test('entry data describes the NeutralWire stdio MCP server', () => {
    const { data } = readCatalog().entries[0]
    expect(data.name).toBe('io.github.rninej/neutralwire')
    expect(data.title).toBe('NeutralWire')
    expect(typeof data.description).toBe('string')
    expect(data.description.length).toBeGreaterThan(0)
    expect(data.description.length).toBeLessThanOrEqual(100)
    expect(data.description).not.toContain('\n')
    expect(data.version).toBe('0.1.0')
    expect(data.websiteUrl).toBe('https://neutralwire.org')
    expect(data.repository).toEqual({
      url: 'https://github.com/rninej/NeutralWire',
      source: 'github',
      subfolder: 'mcp',
    })
    expect(data._meta['org.neutralwire/method']).toBe('https://neutralwire.org/method/')

    expect(Array.isArray(data.packages)).toBe(true)
    expect(data.packages).toHaveLength(1)
    expect(data.packages[0]).toMatchObject({
      registryType: 'github',
      registryBaseUrl: 'https://github.com',
      identifier: 'rninej/NeutralWire',
      version: '0.1.0',
      runtimeHint: 'node',
      packageArguments: [{ type: 'positional', value: 'mcp/server.mjs' }],
      transport: { type: 'stdio' },
    })
  })

  test('file is copied unchanged into the static export and checked by the Pages build', () => {
    const buildScript = fs.readFileSync(
      path.join(ROOT, 'scripts', 'build-static-pages.mjs'),
      'utf8',
    )
    expect(buildScript).toContain("path.join(OUT, '.well-known', 'ai-catalog.json')")
    expect(buildScript).toContain('out/.well-known/ai-catalog.json is missing from the static export')

    if (fs.existsSync(OUT_CATALOG_PATH)) {
      expect(fs.readFileSync(OUT_CATALOG_PATH, 'utf8')).toBe(
        fs.readFileSync(CATALOG_PATH, 'utf8'),
      )
    }
  })

  test('root README has the Glama listing backlink', () => {
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')
    expect(readme).toContain('https://glama.ai/mcp/servers/rninej/NeutralWire')
  })
})
