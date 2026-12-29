# Contributing to NeutralWire

Thanks for helping. NeutralWire is free and open source under the MIT License.
Everyone is welcome. Be kind: read the [Code of Conduct](CODE_OF_CONDUCT.md).

## Good first issue

New to the project? Start here:

1. Open the list of issues labelled
   [`good first issue`](https://github.com/rninej/NeutralWire/labels/good%20first%20issue).
   These are small, well-scoped tasks for a first pull request.
2. Read the issue fully. It says what to do and what "done" looks like.
3. Comment on the issue to say you are working on it, so nobody duplicates work.
4. Make the change on a branch, run the checks, and open one pull request that
   says `Fixes #<issue number>` in the description.
5. A maintainer will review. Small, focused pull requests get merged fastest.

Other labels:

- `help wanted` — bigger tasks that need help. Ask questions in the issue.
- `bug` — something is broken. Say how to reproduce it in your pull request.
- `documentation` — docs fixes and clarifications.

If you are unsure how to start, ask in the issue. Questions are welcome.

## Requirements

- Bun 1.1+ (or Node.js 20+)
- No local database is needed for normal UI work. The app reads news from public sources and stores app state in Firebase.

## Run locally

```bash
git clone https://github.com/rninej/NeutralWire.git
cd NeutralWire
bun install
bun run dev
```

The app runs at `http://localhost:3000`.

### Environment variables

Create a local `.env` (never commit it) only for the services you need:

| Variable | Purpose |
|---|---|
| `VAPID_PRIVATE_KEY` | Web Push. Needed for `bun run build`; any valid key works locally. |
| `FIREBASE_SERVICE_ACCOUNT` | Firebase RTDB service account JSON (raw). Required by server routes that read/write Firebase. |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | Base64-encoded service account JSON (alternative to the above). |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to a service account JSON file (alternative). |
| `ADMIN_PASSWORD_HASH` | SHA-256 hex hash of the admin password for `/debug` and admin APIs. If unset, admin auth fails closed. |
| `NEXT_PUBLIC_GOATCOUNTER_CODE` | Public GoatCounter site code for the `/stats` visit counter. If unset, `/stats` shows a notice and no numbers. |

AI provider keys, Resend, and other optional integrations are read from environment variables where used. See the code under `src/lib/` for the exact names.

## Testing

Run the same checks as CI before opening a pull request. The build needs `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` set:

```bash
bun test tests
bunx tsc --noEmit
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<your public key> VAPID_PRIVATE_KEY=<your private key> bun run build
```

Tests live in the `tests/` directory at the repository root. Add or update tests when you change behaviour, and make sure the whole suite passes. If a test fails for a reason unrelated to your change, say so in the pull request and include the failing test name.

## Make a change

1. Create a branch: `git checkout -b fix/short-description`.
2. Keep changes focused. Do not commit secrets, `.env` files, screenshots, or local notes.
3. Use TypeScript and the existing Tailwind/shadcn components.
4. Run the checks:

```bash
bun run lint
bunx tsc --noEmit
bun run build
```

The build requires `VAPID_PRIVATE_KEY` in the environment. Type errors and lint errors must be fixed; the build does not ignore them.

## Open a pull request

1. Commit and push your branch.
2. Open a pull request against `main` with a short description of the change and how you tested it.
3. Keep one topic per pull request. Screenshots are welcome for UI changes.
4. CI runs install, lint, typecheck and build on every pull request.
5. A maintainer will review. Do not force-push after review starts unless asked.

## Troubleshooting

- `bun run build` fails with a `VAPID_PRIVATE_KEY` error → generate a throwaway key with `node scripts/generate-vapid.js` and export `VAPID_PRIVATE_KEY` (also set `DATABASE_URL` if needed, matching `.github/workflows/ci.yml`).
- Server routes that read Firebase return empty data locally → set `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_SERVICE_ACCOUNT_BASE64`, or `GOOGLE_APPLICATION_CREDENTIALS` in `.env`.
- Admin routes (`/debug`, admin APIs) return `401` → set `ADMIN_PASSWORD_HASH` to the SHA-256 hex digest of your password (admin auth fails closed when unset).
- Port `3000` is already in use → stop the process using port `3000` or start the dev server on another port (`bun run dev -- -p 3001`).
- `bunx tsc --noEmit` fails to resolve the local binary or Windows wrapper → run `node ./node_modules/typescript/bin/tsc --noEmit` after `bun install`.

## Report a security issue

Do not open a public issue. Follow [SECURITY.md](SECURITY.md).
