# NeutralWire MCP: tool directory submissions (internal note)

Not linked from the website. Checked on 30 December 2026. All options are
free. We do not post anything public without Arnav's go-ahead.

## 1. Official MCP Registry

- Registry: <https://registry.modelcontextprotocol.io/>
- Publish guide: <https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx>
- Search: <https://registry.modelcontextprotocol.io/v0/servers?search=neutralwire>
- Files in the repo: `server.json` at the root, `mcpName` in `mcp/package.json`.
- What it asks for: a `server.json` with a supported package. The registry
  accepts npm, PyPI, NuGet, Cargo, OCI and MCPB packages, plus remote servers.
  There is no GitHub-repo-run package type.
- Auth: `mcp-publisher login github` (GitHub device sign-in) or GitHub Actions
  OIDC. Free. Uses the existing GitHub account `rninej`; no new account.
- Current blocker: `neutralwire-mcp` is not on npm yet. We skipped npm publish
  this turn. The npm name `neutralwire-mcp` was free on 30 December 2026.
- When ready:
  1. Publish `mcp/` to npm as `neutralwire-mcp` (needs Arnav's npm account).
  2. Install `mcp-publisher` from the registry releases page.
  3. From the repo root: `mcp-publisher login github`, then
     `mcp-publisher publish`.
  4. Check the listing at the search URL above. Expected name:
     `io.github.rninej/neutralwire`.

## 2. Glama

- Submit page: <https://glama.ai/mcp/servers> -> **Add MCP Server**
- FAQ: <https://glama.ai/mcp/faq> (sections "How do I submit an MCP server?"
  and "How do I claim an MCP server?")
- File in the repo: `glama.json`. Glama's documented schema has `$schema` and
  `maintainers` (GitHub usernames). It has no `owner` or `name` fields.
- What it asks for: GitHub repository URL (`https://github.com/rninej/NeutralWire`),
  display name (`NeutralWire`), and a short description. Glama indexes and
  scores the repo after submission.
- Auth: free. To claim, sign in to Glama and connect GitHub. `rninej` owns the
  repo, so access is immediate. `glama.json` names `rninej` under
  `maintainers` so the listing stays claimed after sync too.
- Claim page pattern: `https://glama.ai/mcp/servers/<namespace>/<slug>/admin`
  (exact URL appears after the listing exists).
- Blocker: none technical. Arnav must click **Add MCP Server** while signed in.
  We do not submit publicly from here.

## 3. Smithery

- Directory: <https://smithery.ai/servers>
- Shutdown notice: <https://smithery.ai/future>
- File in the repo: `smithery.yaml` (stdio start command: `node mcp/server.mjs`,
  no config fields).
- What it asks for: in the old flow, a GitHub repo with `smithery.yaml`.
  Smithery shut down its accounts, API keys, CLI and SDK on 31 October 2026.
  The site is now a public, non-proxied registry powered by Arcade with a
  curated set of verified servers. No open self-serve submit form was found on
  30 December 2026.
- Auth / payment: no accounts or payments are taken now. Nothing to sign up for.
- Blocker: no open submission path. Keep `smithery.yaml` in the repo for
  indexers and any future Smithery intake.
