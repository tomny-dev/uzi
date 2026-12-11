# Transactional email delivery

Optional server-side verification and password-reset email for Uzi applications is `@tomny-dev/uzi/email`. It delivers through the **native Cloudflare Email Sending binding** — the outbound `send_email` binding in your Wrangler configuration — via an injected typed transport. It is server-only, ships no provider SDK and no runtime dependency, and is never imported by the UI bundle. Do not confuse outbound Email Sending with inbound email routing (`email()` handlers); inbound routing is a separate platform feature and out of scope here.

The application owns everything delivery-related: the binding, the sender address and its platform allowlist, branding, trusted link origins, retry decisions and auth policy. Uzi owns the delivery plumbing, validation, templates and failure surfaces only. This module never changes your application's auth policy; see [pending-unverified vs verification-gated access](#pending-unverified-vs-verification-gated-access) below.

## Configuration

Declare the binding in your app-owned Wrangler configuration and restrict the sender on the platform side:

```jsonc
// wrangler.jsonc (application-owned)
{
  "send_email": [
    { "name": "EMAIL", "allowed_sender_addresses": ["noreply@example.com"] }
  ]
}
```

Wire the sender into the optional auth integration:

```ts
import { createAuth } from "@tomny-dev/uzi/auth";
import {
  createPasswordResetEmailCallback,
  createUziEmailSender,
  createVerificationEmailCallback,
  requireSendEmailBinding,
} from "@tomny-dev/uzi/email";

const sender = createUziEmailSender({
  binding: requireSendEmailBinding(env, "EMAIL"),
  from: "noreply@example.com",
});

const auth = createAuth({
  // ...app-owned configuration (database, secret, baseURL)...
  appName: "Example App",
  emailAndPassword: {
    enabled: true,
    sendResetPassword: createPasswordResetEmailCallback({
      sender,
      branding: { appName: "Example App" },
      trustedOrigins: ["https://app.example.com"],
    }),
  },
  emailVerification: {
    sendVerificationEmail: createVerificationEmailCallback({
      sender,
      branding: { appName: "Example App" },
      trustedOrigins: ["https://app.example.com"],
    }),
  },
});
```

`requireSendEmailBinding` reads the binding from your Worker environment (never from globals) and throws a typed `UziEmailConfigError` when it is missing or structurally invalid, before any message is built. `createUziEmailSender` validates the bare sender address once at construction; display names, brackets and address lists are rejected, so the configured sender always matches the shape the platform allowlist restricts.

Without the auth integration you can still call `sender.send({ to, subject, text, html })` directly, or render messages with `renderVerificationEmail` / `renderPasswordResetEmail` (plain text plus escaped HTML, configurable `branding`, `trustedOrigins` enforcement on the embedded link and the optional `supportUrl`).

### Safety behavior built in

- **Bounded inputs.** Subjects, text and HTML bodies are length-checked (conservative defaults, overridable with `limits`) and oversized messages are rejected before any send.
- **Trusted links only.** Verification and reset links must be absolute https URLs whose exact origin is in `trustedOrigins`; loopback http is accepted only with the explicit `allowInsecureLoopback` opt-in. A link to an untrusted origin is a configuration error, and the error never echoes the token-bearing URL.
- **Typed failures, never false delivery.** A missing/invalid binding throws `UziEmailConfigError`; a rejected send throws `UziEmailDeliveryError` carrying only the platform's machine code when it provides a string one. A send that resolves without a message id is treated as unconfirmed, not delivered.
- **No duplicates, no retries.** One `send()` performs exactly one binding call. A rejection gives no guarantee the message was not accepted downstream, so retrying must be a deliberate application decision (see recovery below), and duplicate sends are never automatic.
- **Nothing sensitive is logged.** Recipients, tokens, links and message bodies never appear in this module's errors or logs. Do not add logging around the callbacks that would reintroduce them.

## Pending-unverified vs verification-gated access

These are two different application decisions; this module makes neither for you.

- **Pending-unverified** means the account exists but `emailVerified` is false because the verification email was never confirmed. When Better Auth triggers the verification send in the background during sign-up and that send fails, the sign-up request still completes and the account stays pending-unverified. Delivery failure here does **not** block account creation and must not be described as doing so.
- **Verification-gated access** is your application's policy choice on top of that state: whether pending-unverified accounts may use features, with `AuthPage`'s `notice` surfacing verification status. Gating is application-owned; the email module neither grants nor requires it.

## Recovery and retry guidance

Because a rejected send throws to the caller and no automatic retry exists:

- **Sign-up verification:** surface the failure according to your policy (for example, log the typed error server-side and let the user use the resend-verification flow from `AuthEmailActionPage`). The user-initiated resend is the recovery path; each resend is one deliberate send.
- **Password reset:** the reset callback failure surfaces to the recovery request. Return your standard neutral recovery response, let the user retry the recovery request, and never treat a failed reset send as a completed recovery.
- **Before retrying a rejected send,** decide deliberately: the rejection may have occurred after downstream acceptance. Rate-limit retries through your own flow (the enforced database rate limiter covers the auth endpoints) rather than adding an automatic retry loop.
- **Fail closed on configuration.** A missing binding or invalid sender is a deployment-configuration error; fix the Wrangler configuration or sender allowlist rather than degrading to a path that claims delivery.

## Limitations

- Outbound Email Sending only; no inbound routing, no template dashboard, no open/click tracking and no suppression-list management — those are platform or application concerns.
- Single messages only: no attachments, no multipart alternatives beyond text/HTML, no queuing or scheduled delivery. Long-running or high-volume sending belongs in a queue you own.
- Templates are intentionally minimal, accessible and escaped (plain text plus HTML with a visible fallback link); rich branded templates are application-owned if you need them.
- The module verifies the link's origin, not the link's target application logic; where the link leads after verification remains your application's flow.

## Evidence

Native isolated workerd/Miniflare integration tests run the shipped module with the real `send_email` binding and capture successful deliveries, and cover missing binding, rejected delivery (sender allowlist mismatch), invalid sender and template escaping. A packed consumer test installs the published archive with no other dependencies and drives the full callback flow with an injected transport under plain Node ESM (the representative server-side/SSR-compatible load path). The client boundary scripts keep this module out of the UI bundle.