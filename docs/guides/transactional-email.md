# Transactional email: `@tomny-dev/uzi/email`

Optional server-only transactional email delivery through the application's own native [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/) binding. The export is **outbound Email Sending only** — it is not inbound email routing, and nothing here provisions or configures Cloudflare resources.

Like [`@tomny-dev/uzi/auth`](authentication.md), this module ships no runtime dependency and no provider SDK. The application declares the `send_email` binding in its own Wrangler configuration, owns the binding, sender, branding, URLs and secrets, and injects the binding value. UI-only consumers never install or load it; the UI entry points never import it.

## Configuration

Declare the binding in your Wrangler configuration and restrict the sender through the platform allowlist (`send_email` is not inherited across named environments — declare it wherever you use it):

```jsonc
{
  "send_email": [
    { "name": "EMAIL", "allowed_sender_addresses": ["noreply@example.com"] }
  ]
}
```

Build the transport once per isolate from the Worker environment, then wire the auth callbacks (or use the templates standalone):

```ts
import { createAuthEmailCallbacks, createEmailTransport } from "@tomny-dev/uzi/email";
import { createAuth } from "@tomny-dev/uzi/auth";

const transport = createEmailTransport({
  binding: env.EMAIL, // your native send_email binding value
  bindingName: "EMAIL", // diagnostics only; never sensitive
  from: "noreply@example.com", // app-owned; must be a bare validated address
});

const emailCallbacks = createAuthEmailCallbacks(transport, {
  branding: {
    appName: "Example", // escaped everywhere it renders; bounded
    supportUrl: "https://app.example.com/support", // optional; validated like every link
  },
  trustedOrigins: ["https://app.example.com"], // exact production app origin
});

const auth = createAuth({
  // ...your app-owned auth configuration...
  emailVerification: { sendVerificationEmail: emailCallbacks.sendVerificationEmail },
  emailAndPassword: { enabled: true, sendResetPassword: emailCallbacks.sendResetPassword },
});
```

`buildVerificationEmail` and `buildPasswordResetEmail` render the same templates for any server-generated link, returning a subject, a plain-text body and escaped, accessible HTML.

Every configuration surface is validated before any send:

- the binding must exist and expose the structural `send` surface; otherwise `UziEmailConfigError` fails closed at transport construction
- the sender must be a single bare validated address (no display name, brackets or lists); the same validation guards every recipient, subject and reply-to, plus bounded subject/body lengths and CR/LF rejection so no field can inject headers
- link URLs must be absolute `https`; `http` is accepted only for loopback development hosts (the unspecified `0.0.0.0` address is not loopback) and only with the explicit `allowInsecureLoopback` opt-in. URLs carry single-use tokens, so a rejected URL is never echoed into an error message
- optionally, configure `trustedOrigins`: an allowlist of exact application-owned origins. Entries are normalized (no paths, queries, fragments, credentials or wildcards) and every validated link — the action link and the branding support link alike — must point at one of them by exact origin match, port included; a foreign HTTPS origin is rejected like any other unsafe link. Without the allowlist, the https-only rule with the explicit loopback opt-in is the whole contract

```ts
const emailCallbacks = createAuthEmailCallbacks(transport, {
  branding: { appName: "Example", supportUrl: "https://app.example.com/support" },
  trustedOrigins: ["https://app.example.com"], // exact origins; port significant
  // allowInsecureLoopback: true, // development only; never in production
});
```

The support link follows the same rules as every action link: it is validated with the same options (loopback opt-in and configured allowlist included) and embedded normalized. Verification copy is auth-neutral — templates ask the recipient to confirm or verify the address and never promise what verification unlocks; whether a pending-unverified account may access surfaces stays an application policy decision.

## Failure semantics

Two typed errors, both safe to surface:

- `UziEmailConfigError` — a configuration or input problem (missing/invalid binding, invalid sender, unsafe link, unbounded or malformed message fields). Failures happen before any send.
- `UziEmailDeliveryError` — the platform rejected the send. The underlying binding error is never surfaced or wrapped: platform rejections can carry the recipient or sender address, so only a restricted machine code (when the binding exposes one) is preserved on `error.code`.

A resolved `send` means the platform **accepted** the message; it is not proof the recipient received it, and acceptance is never claimed otherwise: a rejected send always throws. This module never logs recipients, tokens, links or message bodies, and it never retries automatically — exactly one delivery attempt happens per `send` call, so a retry is always an explicit caller decision and duplicate sends never happen silently.

## Verification and access behavior

The helpers preserve the pinned library's semantics; they never swallow a rejection, retry, or decide policy. With Better Auth `1.7.30` (the version the auth integration is verified against), callback rejection therefore behaves as follows:

- **Sign-up verification** is sent through the library's background-task path, which tolerates a failed send: the sign-up request completes and the account stays **pending-unverified**. A rejected verification send does not block account creation and must not be described as doing so.
- **Password-reset requests** await the callback within the request but the library catches and logs a failure; the endpoint still returns its indistinguishable neutral response, so recovery stays enumeration-safe.
- **Explicit verification resends** (the `/send-verification-email` endpoint) surface a callback rejection to the caller as an endpoint failure.

Whether a pending-unverified account may access application surfaces is an **application auth policy decision this module does not change**. By default Better Auth does not require verification for sign-in; enabling `emailAndPassword.requireEmailVerification` or gating surfaces on `user.emailVerified` are explicit application choices. The enforcement point for verification is the delivered single-use link plus the resend flow; document your gating choice wherever account state is surfaced.

## Recovery and retry guidance

- There is no shipped queue, dedupe store or retry policy. A failed delivery is visible to the caller (typed error) or to the application logger through the auth library's own error path; nothing is silently dropped and nothing is silently repeated.
- Retry deliberately, at most once per user action, and only from a context that knows the previous attempt failed. Because verification and reset links are single-use library tokens, resending regenerates nothing dangerous, but hammering resend is rate-limited by the auth integration's database-backed limiter — keep it that way.
- Recovery for a rejected verification send is the user-facing resend flow (`AuthEmailActionPage` in the UI layer, or the library's resend endpoint), not an automatic background retry.
- For a rejected password-reset send, the user can request another reset; the neutral response makes repeated requests indistinguishable.
- If rejections cluster, check platform-side causes first (sender not onboarded/verified, sender outside `allowed_sender_addresses`, domain reputation). The binding's machine code, when present, is the safe diagnostic handle; the raw rejection text may contain addresses and must not be logged.

## Limitations

- One recipient per message: `to` is a single bare validated address; no cc/bcc, mailing lists or broadcast.
- No attachments, custom headers or MIME assembly: text and HTML bodies only, within the module's bounded limits (subject 256, text 100,000, HTML 250,000 characters; address 254).
- No inbound email handling of any kind; the binding is write-only here.
- Templates cover the two account emails (verification, password reset) with configurable app branding and an optional support link; other mail is your composition with the same transport, escaping and URL validation.
- Local simulation (`wrangler dev`, Miniflare) captures sends to local files and logs summaries; nothing is delivered, and no test in this repository ever sends real email.

## Evidence

CI exercises the shipped module natively: real workerd fixtures with the simulated Email Sending binding cover successful delivery (captured text/HTML bodies), missing binding, platform rejection through the sender allowlist, invalid sender and template escaping/unsafe-link rejection; unit tests cover validation bounds, typed errors, no-retry behavior and the never-log guarantee. A packed-archive consumer test installs the published-shape archive with no Better Auth and no provider SDK and exercises the full surface in a plain Node server context.