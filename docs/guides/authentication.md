# Authentication UI and integration

Auth cards and pages default to `layout="fullscreen"`. Inside a page shell, use `layout="embedded"` on `AuthCard`, `AuthPage`, `AuthEmailActionPage`, `SignInPage`, `SignUpPage`, `ForgotPasswordPage` or `ResetPasswordPage`. The host controls height, background and outer padding; the card stays centered horizontally and caps at 400px. Embedded layouts no longer reserve 70dvh.

Prefer the existing `AuthPage`, `AuthCard`, `AuthForm` and `AuthField` instead of introducing another sign-in template. `AuthPage.providers` invokes application-owned OAuth callbacks; `notice` displays application-owned verification status. `AuthEmailActionPage` supports verification resend and password recovery request UI with a neutral confirmation only after the callback completes successfully.

Applications own provider configuration, API requests, session state, secure redirects, reset completion, credentials and authorization. Do not expose raw authentication exceptions to users. Recovery and verification endpoints must return indistinguishable responses for eligible and nonexistent accounts; neutral UI alone is not enumeration protection.

Use an established authentication library, not a Uzi-owned password engine. The optional server-side integration is `@tomny-dev/uzi/auth`, built on a pinned, verified Better Auth install that the application injects; Uzi ships no runtime dependency on it, so UI-only consumers never install or load it and no mandatory peer dependency is introduced.

## Server-side integration: `@tomny-dev/uzi/auth`

The application installs and pins `better-auth` itself (verified against `1.7.30`) and injects the `betterAuth` factory into `createAuth`:

```ts
import { betterAuth } from "better-auth";
import { createAuth } from "@tomny-dev/uzi/auth";

const auth = createAuth({
  betterAuth,
  database: env.DB, // app-owned D1 binding, node:sqlite DatabaseSync, Kysely or an adapter
  secret: env.AUTH_SECRET, // at least 32 characters
  baseURL: "https://app.example.com",
  emailAndPassword: { enabled: true, sendResetPassword },
  emailVerification: { sendVerificationEmail },
});
```

Mount `auth.handler` on the framework's auth route, then read sessions with `auth.getSession(request)` or the standalone `getSession`/`requireSession` helpers. `createAuth` enforces the security defaults and rejects weakening options with `UziAuthConfigError` before calling the injected factory: exact trusted HTTPS origins only (loopback http requires an explicit opt-in), protocol-appropriate `Secure`/`HttpOnly` session cookies, database-stored sessions with no cookie cache so revocation and expiry take effect immediately, database-backed rate limiting always enabled, non-disableable CSRF/origin checks, OAuth state stored in the database with provider tokens encrypted at rest, account linking disabled by default and requiring explicit opt-in, app-owned email callbacks for verification and password recovery, and password resets that revoke existing sessions.

The verification and recovery callbacks stay app-owned. The optional server-only [`@tomny-dev/uzi/email`](transactional-email.md) module provides shared, dependency-free implementations of those callbacks on top of the application's native Cloudflare Email Sending binding, with bounded inputs, typed failures and accessible templates; it never changes the application's verification or access policy.

### Compatibility and evidence

The native D1 integration tests exercise app-owned migrations generated from the pinned install, secure cookies, email verification, recovery, session expiry/revocation, trusted-origin rejection and database-backed rate limiting. A separate fixture runs the auth handler inside real workerd with D1; its test-only esbuild adapter replaces the pinned Kysely adapter's guarded `node:sqlite` import because it cannot be statically bundled for that runtime. This is not proof that an unmodified dependency bundles with every Worker framework.

The `examples/auth-next` fixture exercises Next.js App Router with `node:sqlite`, including a production Next build, route tests and an OpenNext/Cloudflare adapter build in CI; a runtime fixture builds the app through that pipeline and executes the produced worker against a disposable local D1 (no deployment, no live resources). Account linking is exercised end-to-end against a disposable, loopback-only synthetic identity provider on native D1 with the pinned install: a trusted provider with a verified identity links into the existing verified account, a different-email identity is never merged into an existing account, and an unverified identity from an untrusted provider fails closed without a session or a linked account. The example ships an app-owned D1-compatible adapter wiring for that runtime: inside a Cloudflare Worker request the application's `DB` D1 binding owns the schema; the Node route keeps its `node:sqlite` database. The runtime fixture executes the produced worker through the pinned wrangler local-dev pipeline (the same bundling and workerd runtime as the deployment path) against a disposable local D1 with the example's own migrations applied — covering signup persistence, authenticated session reads, cross-origin rejection (403) and revocation rejection — on the loopback development origin, with no deployment, live identity provider or email delivery. The https `Secure` cookie behavior stays covered by the native D1 fixtures. Configuration assertions cover OAuth state, token encryption and linking defaults; the synthetic-provider integration tests exercise the real OAuth callback protocol, but not a live identity provider.

### Application integration checklist

- Generate and review migrations using the same pinned library and database adapter; apply them through the application's existing migration process. Keep signing secrets and provider credentials server-side and out of client bundles, logs and fixtures.
- Register the exact environment-specific OAuth callback URLs with each provider. Allowlist exact trusted application origins and constrain post-auth redirects to approved destinations. Never disable origin or state checks to resolve configuration errors.
- Send verification and recovery messages from app-owned server callbacks using short-lived, single-use links. Keep responses neutral to avoid account enumeration; never log or persist recovery tokens in browser storage.
- List and revoke sessions through authenticated server endpoints scoped to the current account. Rotate credentials and revoke affected sessions after security events; never trust UI session identifiers as authorization.
- Retain the enforced database rate limiter. If using Turnstile, validate its response on the server before protected actions; a client-only challenge is not a security control.
- Keep account linking off unless the application explicitly needs it. Before enabling, verify provider identity and email trust, require an authenticated account for explicit linking, disallow different-email linking, and test mismatched identities, callback state and account ownership using isolated fixtures.

Applications still own everything: all schemas and migrations stay app-owned (generate them from the pinned install or the Better Auth CLI); never use a common user database by default; public signup grants no application permissions; provider configuration, email delivery, secure redirects and every authorization decision stay in the application. The UI layer composes with `SignInPage`, `SignUpPage`, `ResetPasswordPage`, `AuthEmailActionPage` and `AuthSessionsPanel` from `@tomny-dev/uzi`; no remote services are required for UI tests.

## Reset completion

Render `ResetPasswordPage` on the app-owned reset route. The application reads the single-use, expiring recovery token from its own URL and passes it in; the component shows a neutral invalid-or-expired message with no form when the token is missing, so recovery endpoints and UI never distinguish eligible from nonexistent accounts. Pass the app's password length policy (`minPasswordLength`, `passwordMaxLength`), disable while checking eligibility, and provide `onSubmit({ token, password })` that resolves only after the server confirms the reset (without a handler, submission is disabled); reject on failure to surface the sanitized retry alert (the raw error goes to `onError`, never to users). Keep the reset token out of unrelated props, persistent storage, logs and analytics; the component preserves submitted password characters exactly and never trims. The app enforces policy server-side, revokes sessions according to its policy, and chooses safe sign-in/recovery navigation via the footer or back link. Remount the form when switching reset transactions. A success message is not proof of an authenticated session. UI-only consumers do not need an auth library.

## Link contrast

Auth links use the theme tokens `--uzi-link` and `--uzi-link-hover`, independently of button fills. When overriding these tokens, check both states against the card background at 4.5:1 or higher.
