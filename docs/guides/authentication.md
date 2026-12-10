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

Mount `auth.handler` on the framework's auth route, then read sessions with `auth.getSession(request)` or the standalone `getSession`/`requireSession` helpers. `createAuth` enforces the security defaults and rejects weakening options with `UziAuthConfigError` before calling the injected factory: exact trusted HTTPS origins only (loopback http requires an explicit opt-in), protocol-appropriate `Secure`/`HttpOnly` session cookies, database-stored sessions with no cookie cache so revocation and expiry take effect immediately, database-backed rate limiting always enabled, non-disableable CSRF/origin checks, OAuth state stored in the database with provider tokens encrypted at rest, app-owned email callbacks for verification and password recovery, and password resets that revoke existing sessions.

The compatibility boundary this module replaces is fully validated in-repo: real native workerd with D1 bindings (`packages/auth/test`), migrations generated from the pinned install, secure cookie/session expiry and revocation, OAuth state, strict trusted origins, verified email and account linking, database-backed rate limiting, and isolated test credentials with no real secrets. The `examples/auth-next` example runs the same integration on Next.js App Router with a `node:sqlite` database. OpenNext is not exercised in-repo; the same fetch-handler surface with a D1 binding is covered by the native workerd tests and `examples/cloudflare-app`.

Applications still own everything: all schemas and migrations stay app-owned (generate them from the pinned install or the Better Auth CLI); never use a common user database by default; public signup grants no application permissions; provider configuration, email delivery, secure redirects and every authorization decision stay in the application. The UI layer composes with `SignInPage`, `SignUpPage`, `ResetPasswordPage`, `AuthEmailActionPage` and `AuthSessionsPanel` from `@tomny-dev/uzi`; no remote services are required for UI tests.

## Reset completion

Render `AuthPasswordResetPage` on the app-owned reset route. Pass the app’s password length policy, disable while checking eligibility, and resolve `onSubmit(password)` only after the server confirms the reset; reject on failure. Keep reset tokens out of Uzi props, storage, logs and analytics. The app must verify the single-use, expiring token and enforce password policy on the server, revoke sessions according to its policy, and choose safe sign-in/recovery navigation via the footer. Remount the form when switching reset transactions. A success message is not proof of an authenticated session. Never send the confirmation field or trim the submitted password. UI-only consumers do not need an auth library.
