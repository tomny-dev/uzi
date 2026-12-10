# Authentication UI and integration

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

The compatibility boundary this module replaces is fully validated in-repo: real native workerd with D1 bindings (`packages/auth/test`), migrations generated from the pinned install, secure cookie/session expiry and revocation, OAuth state, strict trusted origins, verified email and account linking, database-backed rate limiting, and isolated test credentials with no real secrets. The `examples/auth-next` example runs the same integration on Next.js App Router with a `node:sqlite` database. OpenNext is not exercised in-repo; the same fetch-handler surface with a D1 binding is covered by the native workerd tests and `examples/cloudflare-app`.

Applications still own everything: all schemas and migrations stay app-owned (generate them from the pinned install or the Better Auth CLI); never use a common user database by default; public signup grants no application permissions; provider configuration, email delivery, secure redirects and every authorization decision stay in the application. The UI layer composes with `SignInPage`, `SignUpPage`, `ResetPasswordPage`, `AuthEmailActionPage` and `AuthSessionsPanel` from `@tomny-dev/uzi`; no remote services are required for UI tests.

## Reset completion

Render `ResetPasswordPage` on the app-owned reset route. The application reads the single-use, expiring recovery token from its own URL and passes it in; the component shows a neutral invalid-or-expired message with no form when the token is missing, so recovery endpoints and UI never distinguish eligible from nonexistent accounts. Pass the app's password length policy (`minPasswordLength`, `passwordMaxLength`), disable while checking eligibility, and provide `onSubmit({ token, password })` that resolves only after the server confirms the reset (without a handler, submission is disabled); reject on failure to surface the sanitized retry alert (the raw error goes to `onError`, never to users). Keep the reset token out of unrelated props, persistent storage, logs and analytics; the component preserves submitted password characters exactly and never trims. The app enforces policy server-side, revokes sessions according to its policy, and chooses safe sign-in/recovery navigation via the footer or back link. Remount the form when switching reset transactions. A success message is not proof of an authenticated session. UI-only consumers do not need an auth library.
