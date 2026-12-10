# auth-next example

A representative Next.js (App Router) application using the optional `@tomny-dev/uzi/auth` server-side integration:

- **Pinned Better Auth**: `better-auth` at an exact version (`1.7.30`), installed by the application, injected into `createAuth`. Uzi ships no runtime dependency on it.
- **Application-owned database**: `node:sqlite` (`DatabaseSync`), configured through `AUTH_DB_PATH` (`:memory:` for tests, `auth.db` by default). Migrations are generated from the pinned install with `better-auth/db/migration` and applied on first use.
- **Fetch handler route**: `app/api/auth/[...all]/route.ts` forwards GET/POST requests to `auth.handler`, exactly like the Better Auth handler.
- **Database-backed sessions**: the home page reads the session through `getSession` on every request, so revocation and expiry take effect immediately.

## Environment

| Variable | Required | Meaning |
| --- | --- | --- |
| `AUTH_SECRET` | yes | Random string of at least 32 characters, e.g. `openssl rand -base64 48`. |
| `AUTH_BASE_URL` | no | Exact public origin. Defaults to `http://localhost:3000`, allowed as a loopback http origin only. Production must use `https://`. |
| `AUTH_DB_PATH` | no | SQLite database file. Defaults to `./auth.db`; set `:memory:` for tests. |

## Commands

```bash
pnpm --filter @tomny-dev/auth-next-example dev        # next dev on http://localhost:3000
pnpm --filter @tomny-dev/auth-next-example typecheck  # tsc --noEmit
pnpm --filter @tomny-dev/auth-next-example build      # next build
pnpm --filter @tomny-dev/auth-next-example test        # node:test route tests (in-memory database)
pnpm --filter @tomny-dev/auth-next-example build:opennext # representative OpenNext/Cloudflare bundle build
```

The tests exercise the real route handler end to end against the real pinned Better Auth install: signup with `Secure`/`HttpOnly` session cookies, `get-session`, cross-origin rejection (403), wrong-password rejection (401) and immediate session revocation on sign-out. No real credentials or remote services are involved.

## Scope notes

- Email delivery is stubbed with logging; production applications wire their own provider through the app-owned `emailVerification` / `emailAndPassword` callbacks.
- The UI components (`SignInPage`, `SignUpPage`, `ResetPasswordPage`, ...) render in the client layer; see `docs/guides/authentication.md`.
- `build:opennext` is build-only, representative compatibility evidence: CI builds this app through the OpenNext/Cloudflare adapter pipeline (pinned via the lockfile) without deploying or contacting any live resource. Running that worker would still need the application's own D1-compatible database adapter, because the example's `node:sqlite` database is Node-only; the same `fetch`-handler surface with a D1 binding is covered natively in the `packages/auth` workerd tests and the `examples/cloudflare-app` example.