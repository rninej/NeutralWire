# NeutralWire MCP server
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-rninej-neutralwire-aa224412/badge.svg)](https://www.tensorblock.co/mcp/servers/github-rninej-neutralwire-aa224412)


A local [MCP](https://modelcontextprotocol.io/) server for Claude Code, Codex,
Cursor and other AI agents. It reads NeutralWire's public static JSON from
[neutralwire.org](https://neutralwire.org) so an agent can answer questions
about news coverage and bias, with a link back to the source page.

- No API key, no account, no tracking.
- No dependencies: Node.js 18 or later and the standard library only.
- Reads only `neutralwire.org`: `/data/open-data.json`,
  `/data/stories/<id>.json` and `/data/outlet-slugs.json`.

Bias labels are NeutralWire's own ratings. They describe an outlet's general
editorial stance, not the facts of a story. Read
[neutralwire.org/method](https://neutralwire.org/method/). Data is CC BY 4.0.
Cite NeutralWire with [neutralwire.org/cite](https://neutralwire.org/cite/).

## Tools

| Tool | What it does |
| --- | --- |
| `find_story` | Search stories by keyword or topic and optional UTC day. Returns title, summary, dates, topic, outlet count, lean counts and the story link. |
| `compare_coverage` | Give a story id or URL. Returns left, centre and right outlet groups with each outlet's leaning and headline. |
| `outlet_bias` | Give an outlet name or slug. Returns its NeutralWire leaning, country and outlet page link. |
| `blindspots` | Find stories where one side (left or right) has little or no coverage. Filter by topic keyword, UTC day or side. |

Every result includes a `neutralwire.org` link and a plain note that bias
labels are NeutralWire's own ratings, plus a link to `/method/`. Network
errors and unknown ids return a clear message and never crash the server.

## Setup

One-line run from GitHub, no clone and no npm publish needed:

```bash
npx -y github:rninej/NeutralWire
```

### Copy-paste install

**Cursor** — add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in one project):

```json
{
  "mcpServers": {
    "neutralwire": {
      "command": "npx",
      "args": ["-y", "github:rninej/NeutralWire"]
    }
  }
}
```

**Claude Code** — one command:

```bash
claude mcp add neutralwire -- npx -y github:rninej/NeutralWire
```

Check it with `claude mcp list` or `claude mcp get neutralwire`.

**Codex** — add to `~/.codex/config.toml`:

```toml
[mcp_servers.neutralwire]
command = "npx"
args = ["-y", "github:rninej/NeutralWire"]
```

### Run from a clone (faster than npx)

```bash
git clone https://github.com/rninej/NeutralWire.git
cd NeutralWire
node mcp/server.mjs --help
```

Use the absolute path to `mcp/server.mjs` if you prefer a local command
(`"command": "node"`, `"args": ["/absolute/path/to/NeutralWire/mcp/server.mjs"]`).
The `npx github:` route installs the site dependencies too, so it is slower.
`npx neutralwire-mcp` works after the `mcp/` package is published to npm.
That is not done yet.

### Agent skill

`skill/neutralwire/SKILL.md` is a Claude Code / skills-format skill. Copy the
folder to `~/.claude/skills/neutralwire/` for all projects, or to
`.claude/skills/neutralwire/` for one project. The skill tells the agent when
to use NeutralWire and how to call the MCP tools or fetch the JSON directly
when no MCP server is connected.

### Change the data host

Set `NEUTRALWIRE_BASE_URL` to use a local build or a mirror:

```bash
NEUTRALWIRE_BASE_URL=http://localhost:3000 node mcp/server.mjs
```

## Where it is listed

- **Official MCP Registry**: `server.json` is at the repository root for
  `io.github.rninej/neutralwire`. Publishing waits for the `neutralwire-mcp`
  npm package, because the registry accepts npm, PyPI, NuGet, Cargo, OCI or
  MCPB packages, not a GitHub-run command. `mcp/package.json` has the matching
  `mcpName` field. No listing URL exists yet.
- **Glama**: [glama.ai/mcp/servers/rninej/NeutralWire](https://glama.ai/mcp/servers/rninej/NeutralWire).
  `glama.json` at the repository root names `rninej` as maintainer.
- **PulseMCP**: the AI Catalog file is at
  `/.well-known/ai-catalog.json` on neutralwire.org. PulseMCP reads it and
  re-polls for changes. Submit the URL at
  [pulsemcp.com/submit](https://www.pulsemcp.com/submit). No account needed.
- **Smithery**: `smithery.yaml` at the repository root starts the server with
  `node mcp/server.mjs`. Smithery shut down its accounts, CLI and proxy on
  31 October 2026 and is now a public registry powered by Arcade with a
  curated set of verified servers. No open self-serve submit form was found.

No paid listing is used anywhere. Internal submission notes are in
`mcp/SUBMIT.md`.

## Example prompts

- "How do left, centre and right outlets cover the Tube strike story? Use NeutralWire."
- "Is BBC News rated left, centre or right on NeutralWire? Link the outlet page."
- "Find recent stories about climate. Give me links."
- "Compare how The Guardian and Daily Mail cover the same story."
- "Show blindspot stories from today where the right has little coverage."
- "Which outlets covered the California death penalty story? List each headline."

## Manual test

Send two JSON-RPC lines to the server:

```bash
printf '%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | node mcp/server.mjs
```

To call a tool:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"outlet_bias","arguments":{"outlet":"BBC News"}}}' \
  | node mcp/server.mjs
```

Logs never go to stdout. The server writes only JSON-RPC responses to stdout.
