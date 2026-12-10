# Uzi auth (private implementation workspace)

Optional server-side authentication for Uzi applications, built on a pinned, verified [Better Auth](https://www.betterauth.dev/) install that **the application injects**. This package lives in the Uzi repository and ships no runtime dependency on Better Auth: UI-only consumers never install it and never load it.

The only maintained public entry point is `@tomny-dev/uzi/auth`. Uzi owns no account data: the application owns the database binding, migrations, signing secret, email callbacks, provider configuration and every authorization decision.

## Usage in a workspace

```ts
import { betterAuth } from "better-auth"; // the application's own pinned install
import { createAuth, getSession } from "@tomny-dev/uzi/auth";

const auth = createAuth({
  betterAuth, // injected factory: Uzi never imports Better Auth itself
  database: env.DB, // app-owned: a D1 binding, node:sqlite DatabaseSync, Kysely or an adapter
  secret: env.AUTH_SECRET, // app-owned, at least 32 characters
  baseURL: "https://app.example.com", // exact origin; http is allowed for loopback hosts only
  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url }) => mailer.send(user.email, url),
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => mailer.send(user.email, url),
  },
});

export default {
  fetch: (request) =>
    request.url.includes("/api/auth/")
      ? auth.handler(request)
      : handleApp(request),
};

// Anywhere in the request lifecycle:
const session = await getSession(auth, request); // or auth.getSession(request)
```

## Enforced security defaults

`createAuth` validates the application configuration and merges enforced defaults; weakening keys are rejected with `UziAuthConfigError` before the injected factory is ever called:

- exact trusted HTTPS origins only; http is allowed exclusively for loopback hosts and only with an explicit `allowInsecureLoopback` opt-in
- protocol-appropriate `Secure`/`HttpOnly` session cookies
- database-stored sessions with no cookie cache, so revocation and expiry take effect immediately on every read
- database-backed rate limiting, always enabled and always stored in the application's database
- CSRF and origin checks that cannot be disabled through this module
- OAuth state stored in the database, provider tokens encrypted at rest, account linking disabled unless explicitly enabled by the application, never merging different-email accounts implicitly
- verified-email and password-recovery flows wired to app-owned callbacks, with password resets revoking existing sessions

## Boundaries

- Uzi ships no runtime Better Auth dependency; the application pins and installs `better-auth` itself (verified against `1.7.30`).
- All database schemas and migrations stay application-owned; generate them from the pinned install (`better-auth/db/migration`) or the Better Auth CLI.
- The UI entry points (`@tomny-dev/uzi`) never import this module; `scripts/verify-client-boundary.mjs` and `scripts/verify-ui-only-consumer.mjs` enforce the split.
- Public signup grants no application permissions; authorization stays application-owned.
- Integration coverage stays self-contained: native workerd D1 fixtures with the pinned install (migrations, sessions, revocation, rate limiting) plus a disposable loopback-only synthetic identity provider for account-linking behavior.