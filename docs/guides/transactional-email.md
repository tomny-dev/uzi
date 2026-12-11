# Transactional email: `@tomny-dev/uzi/email`

Optional server-side transactional email for Uzi applications, delivered through the application's native Cloudflare Email Sending (`send_email`) binding. The module ships no runtime dependency and no provider SDK: delivery goes through a typed transport the application injects, so UI-only consumers never install or load it. This is outbound Email Sending only; inbound email routing is a different Cloudflare product.

Tracking issue: [#175](https://github.com/tomny-dev/uzi/issues/175). Downstream origin: ComputeShare CSHARE-28.

## Configuration

The application owns every delivery decision: the binding name and its allowed sender/destination policy, the verified sender address, branding, action URLs and all secrets. Declare the binding in your own Worker configuration (never in Uzi):

```jsonc
// wrangler.jsonc — application-owned
{
  "send_email": [
    {
      "name": "EMAIL_SENDING",
      "allowed_sender_addresses": ["noreply@example.com"]
    }
  ]
}
```

Your Worker needs a compatibility date of 2024-04-03 or later (the default for accounts provisioned after that date): the binding is an RPC surface, and older compatibility dates cannot call it.

Then wire the sender into the auth integration from `@tomny-dev/uzi/auth`:

```ts
import { createAuth } from "@tomny-dev/uzi/auth";
import {
  createPasswordResetEmailCallback,
  createUziEmailSender,
  createVerificationEmailCallback,
  requireEmailBinding,
} from "@tomny-dev/uzi/email";

const sender = createUziEmailSender({
  transport: requireEmailBinding(env, "EMAIL_SENDING"),
  from: "noreply@example.com",
  replyTo: "support@example.com",
  branding: { appName: "Example App", supportEmail: "support@example.com" },
});

const auth = createAuth({
  betterAuth, // your pinned Better Auth install
  database: env.DB,
  secret: env.AUTH_SECRET,
  baseURL: "https://app.example.com",
  emailAndPassword: {
    enabled: true,
    sendResetPassword: createPasswordResetEmailCallback(sender),
  },
  emailVerification: {
    sendVerificationEmail: createVerificationEmailCallback(sender),
  },
});
```

`createUziEmailSender` validates the sender, reply-to, branding and URL policy up front and rejects everything unbounded with `UziEmailConfigError` that names the offending field without echoing its value. `sendVerificationEmail`/`sendPasswordResetEmail` render the shared accessible templates (plain text plus escaped HTML) and send exactly one message. `sendMessage` sends a fully composed message through the same validation. The templates embed the action URL with HTML escaping; URLs must be https, or loopback http only with an explicit `allowInsecureLoopback` opt-in that mirrors the auth module's development origin rule.

## Failure surfaces

- **Missing or invalid binding**: `requireEmailBinding` throws `MissingEmailBindingError` naming the binding, before any message is composed.
- **Rejected send**: the binding's own sender/destination policy rejects the message; the sender throws `UziEmailSendError` with `reason: "not_allowed"`.
- **Failed send**: any other transport failure throws `UziEmailSendError` with `reason: "transport_failed"`; delivery is unconfirmed.
- A resolved send is the only proof of delivery: the sender resolves `{ delivered: true }` only when the transport accepted the message. Underlying transport error messages can quote recipients, so they are never copied into the typed error; typed errors are safe to log. This module never logs recipients, tokens, links or message bodies itself.

## Account-state semantics: pending-unverified vs verification-gated access

This module makes **no changes to application auth policy**, and nothing in it should be read as one:

- **Pending-unverified accounts**: Better Auth creates the account row when signup succeeds, regardless of whether the verification email was delivered. A failed or rejected send does not delete the account and does not by itself gate anything.
- **Verification-gated access is an application decision**: whether unverified accounts may sign in, use features or hold sessions is enforced by the application (for example by checking `emailVerified` on the session via `@tomny-dev/uzi/auth` session helpers) and by the Better Auth `emailVerification` options the application chooses. Uzi neither enables nor disables gating.

## Background-send failure behavior

- The Better Auth callbacks fire once per library request. If delivery fails, the typed error propagates into Better Auth's own callback handling; the module neither swallows errors nor retries and never reports failure as success.
- Because sends happen inside the request that triggers them, a delivery failure can surface as a failed signup or recovery request depending on the library's handling. If your policy requires signup to succeed even when email delivery fails, wrap the callback in your own `try/catch` and decide explicitly what to do with the failure; keep the decision visible in your code.
- Neutral responses: keep verification and recovery endpoints indistinguishable for eligible and nonexistent accounts (see the [authentication guide](./authentication.md)); delivery failures must not become an enumeration or oracle channel.

## Limitations, recovery and retry guidance

- **Single attempt, by design.** There is no retry, queueing or duplicate-send logic in this module. If you add retries, do it application-side with your own idempotency reasoning: a `transport_failed` send has unconfirmed delivery, so a retry can produce a second message. Verification and reset links are single-use in Better Auth, so a duplicate message is a UX cost, not a security issue, but rate limits still apply.
- **Binding policy is authoritative.** The binding's allowed sender/destination list decides acceptance in production; local Miniflare simulation enforces the same configuration. An address the binding is not allowed to use fails with `not_allowed` — fix the binding configuration rather than loosening module validation.
- **Bounded inputs.** Addresses, subjects, bodies, URLs, branding values and headers are length- and charset-bounded (exported `EMAIL_*_MAX_LENGTH` constants); oversized or header-breaking input is rejected before composition. Message bodies are capped at 256 KiB each; keep templates small.
- **One recipient per message.** Transactional account mail only; never use this surface for bulk or broadcast delivery.
- **Workers runtime.** The subpath is ESM-only and server-side; it is never imported by the UI bundle (`scripts/verify-client-boundary.mjs` and the packed-consumer checks enforce this).

## Validation

```bash
pnpm --filter @tomny-dev/email lint
pnpm --filter @tomny-dev/email test
pnpm --filter @tomny-dev/email build
node scripts/verify-email-consumer.mjs
```

Coverage includes native workerd/Miniflare fixtures with the real `send_email` binding (successful delivery, missing binding, binding-policy rejection, invalid sender, template escaping) and an independent packed-consumer check that installs the archive in an isolated consumer and exercises the same guarantees in a plain Node server context. The local binding simulates delivery and never sends real email; these checks are not proof of live provider behavior.