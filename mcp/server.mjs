#!/usr/bin/env node
/**
 * NeutralWire local MCP server (stdio transport, no dependencies).
 *
 * Run: node mcp/server.mjs
 * Or:  npx neutralwire-mcp (after npm publish) / npx -y github:rninej/NeutralWire
 *
 * Env: NEUTRALWIRE_BASE_URL (default https://neutralwire.org)
 */
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { createClient } from './lib/client.mjs'
import { TOOL_DEFINITIONS, callTool } from './lib/tools.mjs'

export const SERVER_INFO = { name: 'neutralwire-mcp', version: '0.1.0' }
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
const DEFAULT_PROTOCOL_VERSION = '2024-11-05'

const INSTRUCTIONS =
  'Use NeutralWire to compare left, centre and right news coverage. Tools: find_story, compare_coverage, outlet_bias, blindspots. Always include the neutralwire.org link for the item and say that bias labels are NeutralWire\'s own ratings (https://neutralwire.org/method/). No API key needed.'

function rpcError(id, code, message, data) {
  const error = { code, message }
  if (data !== undefined) error.data = data
  return { jsonrpc: '2.0', id: id ?? null, error }
}

export function createRpcHandler({ client = createClient() } = {}) {
  async function handleMessage(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      return rpcError(null, -32600, 'Invalid Request')
    }
    const hasId = Object.prototype.hasOwnProperty.call(message, 'id')
    const id = hasId ? message.id : null
    if (typeof message.method !== 'string' || message.method.length === 0) {
      return rpcError(id, -32600, 'Invalid Request: method is required')
    }
    if (!hasId) {
      // Notifications (for example notifications/initialized) get no reply.
      return null
    }
    switch (message.method) {
      case 'initialize': {
        const requested = message.params?.protocolVersion
        const protocolVersion =
          typeof requested === 'string' && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
            ? requested
            : DEFAULT_PROTOCOL_VERSION
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { ...SERVER_INFO },
            instructions: INSTRUCTIONS,
          },
        }
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} }
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: TOOL_DEFINITIONS } }
      case 'tools/call': {
        const name = message.params?.name
        if (typeof name !== 'string' || !name) {
          return rpcError(id, -32602, 'Invalid params: tools/call needs a tool name')
        }
        const args =
          message.params?.arguments && typeof message.params.arguments === 'object'
            ? message.params.arguments
            : {}
        const result = await callTool(client, name, args)
        const isError = Boolean(result && result.error)
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            structuredContent: result,
            isError,
          },
        }
      }
      default:
        return rpcError(id, -32601, `Method not found: ${message.method}`)
    }
  }
  return { handleMessage }
}

export function startStdioServer({
  input = process.stdin,
  output = process.stdout,
  client = createClient(),
} = {}) {
  const { handleMessage } = createRpcHandler({ client })
  const rl = createInterface({ input, crlfDelay: Infinity })

  const write = (payload) => {
    try {
      output.write(`${JSON.stringify(payload)}\n`)
    } catch {
      // Output closed; nothing else to do.
    }
  }

  rl.on('line', (line) => {
    const text = line.trim()
    if (!text) return
    let message
    try {
      message = JSON.parse(text)
    } catch {
      write(rpcError(null, -32700, 'Parse error: message must be valid JSON'))
      return
    }
    Promise.resolve(handleMessage(message))
      .then((response) => {
        if (response) write(response)
      })
      .catch((err) => {
        const id = message && typeof message === 'object' && 'id' in message ? message.id : null
        write(rpcError(id, -32603, `Internal error: ${err?.message || String(err)}`))
      })
  })

  rl.on('error', () => {})
  return rl
}

function printHelp() {
  process.stdout.write(
    [
      'neutralwire-mcp — local MCP server for NeutralWire',
      '',
      'Usage:',
      '  node mcp/server.mjs            Start the stdio MCP server',
      '  node mcp/server.mjs --help     Show this help',
      '  node mcp/server.mjs --version  Show the version',
      '',
      'Tools: find_story, compare_coverage, outlet_bias, blindspots',
      'Setup: see mcp/README.md',
      'Env: NEUTRALWIRE_BASE_URL (default https://neutralwire.org)',
      '',
    ].join('\n'),
  )
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const arg = process.argv[2]
  if (arg === '--help' || arg === '-h') {
    printHelp()
  } else if (arg === '--version' || arg === '-v') {
    process.stdout.write(`${SERVER_INFO.version}\n`)
  } else {
    startStdioServer()
  }
}
