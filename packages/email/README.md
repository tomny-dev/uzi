# Uzi email (private implementation workspace)

Optional server-side transactional email for Uzi applications, delivered through the application's own native [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/) binding. This package lives in the Uzi repository and ships **no runtime dependency and no provider SDK**: the application declares the `send_email` binding in its own Wrangler configuration and injects the binding value.

The only maintained public entry point is `@tomny-dev/uzi/email`. This is **outbound Email Sending only**; it is not inbound email routing. Uzi owns no binding, sender, branding, URL or secret: the application owns all of them.

## Usage in a workspace

```ts
import {
  createAuthEmailCallbacks,
  createEmailTransport,
} from "@tomny-dev/uzi/email";

// The application's own native binding value from its Worker environment.
const transport = createEmailTransport({
  binding: env.EMAIL, // send_email binding declared in the app's Wrangler config
  bindingName: "EMAIL", // diagnostics only
  from: "noreply@example.com", // app-owned, validated bare sender
});

// Optional: wire the Better Auth callbacks from the auth integration.
const emailCallbacks = createAuthEmailCallbacks(transport, {
  branding: { appName: "Example", supportUrl: "https://example.com/support" },
});

const auth = createAuth({
  // ...the app's own auth configuration...
  emailVerification: { sendVerificationEmail: emailCallbacks.sendVerificationEmail },
  emailAndPassword: {
    enabled: true,
    sendResetPassword: emailCallbacks.sendResetPassword,
  },
});
```

Templates are also usable standalone: `buildVerificationEmail` and `buildPasswordResetEmail` render a subject, a plain-text body and escaped, accessible HTML for any link your server generates.

## Guarantees

- missing or structurally invalid bindings and invalid senders fail closed with `UziEmailConfigError` before any send
- rejected sends surface `UziEmailDeliveryError`; delivery is never claimed on rejection, and the underlying binding error (which may carry the recipient or sender) is never surfaced or logged
- recipients, tokens, links and message bodies are never logged by this module
- exactly one delivery attempt per send: no automatic retry, no silent duplicate send
- shared sender/recipient validation, bounded subject and body inputs, and header-injection rejection
- link URLs are validated as trusted (absolute https; loopback http — never the unspecified `0.0.0.0` address — only behind an explicit development opt-in) and are never echoed into error messages; an optional `trustedOrigins` allowlist enforces exact application-owned origins (port significant) on every action and support link

## Boundaries

- The application owns the Wrangler `send_email` binding, its sender allowlist (`allowed_sender_addresses`), the sender address, branding, links and every secret; nothing here configures or provisions Cloudflare resources.
- Better Auth stays application-owned and injected: this module types its auth callback helpers structurally and ships no Better Auth dependency.
- The UI entry points (`@tomny-dev/uzi`) never import this module; it is server-only and never part of a client bundle.
- No delivery queue, retry policy or dedupe store is shipped: recovery and retry guidance lives in `docs/guides/transactional-email.md`, and any retry is an explicit caller decision.