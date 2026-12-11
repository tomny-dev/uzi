# Uzi email (private implementation workspace)

Optional server-side transactional email delivery for Uzi applications, built on the **native Cloudflare Email Sending binding** (the outbound `send_email` binding — not inbound email routing) through an injected typed transport. This package lives in the Uzi repository and ships no runtime dependency and no provider SDK.

The only maintained public entry point is `@tomny-dev/uzi/email`. Uzi owns no delivery: the application owns the binding, the sender address and its allowlist, the branding, the trusted link origins, the retry decision and every auth-policy consequence.

## Usage in a workspace

```ts
import {
  createUziEmailSender,
  createVerificationEmailCallback,
  createPasswordResetEmailCallback,
  requireSendEmailBinding,
} from "@tomny-dev/uzi/email";

const sender = createUziEmailSender({
  // The app's `send_email` binding from its Wrangler configuration:
  binding: requireSendEmailBinding(env, "EMAIL"),
  from: "noreply@example.com", // app-owned; the binding allowlists it
});

const branding = { appName: "Example App" };
const trustedOrigins = ["https://app.example.com"];

const auth = createAuth({
  // ...app-owned @tomny-dev/uzi/auth configuration...
  emailAndPassword: {
    enabled: true,
    sendResetPassword: createPasswordResetEmailCallback({
      sender, branding, trustedOrigins,
    }),
  },
  emailVerification: {
    sendVerificationEmail: createVerificationEmailCallback({
      sender, branding, trustedOrigins,
    }),
  },
});
```

See `docs/guides/transactional-email.md` for the full configuration, limitations and recovery guidance.

## Enforced delivery guarantees

- Shared sender/configuration validation: bare validated sender addresses, bounded subject/body sizes, exact trusted HTTPS link origins (loopback http only with an explicit opt-in), before any message is built.
- Typed failures: a missing or invalid binding throws `UziEmailConfigError`; a rejected send throws `UziEmailDeliveryError` (with the platform's machine code when it provides one). A rejection is never reported as delivery, and a send that resolves without a message id is treated as unconfirmed.
- Exactly one binding call per send: no automatic retries and no automatic duplicate sends. Callers own retry decisions.
- No logging: recipients, tokens, links and message bodies never reach this module's error messages or logs; error paths never echo addresses or token-bearing URLs.
- Accessible templates: verification and password-reset messages render as plain text plus escaped HTML with configurable app branding; message links are rejected unless their exact origin is trusted.

## Boundaries

- This module never changes application auth policy. A rejected background verification send leaves the account pending-unverified and the auth request completes; whether a pending-unverified account may access a feature is the application's decision. See the guide for the pending-unverified vs verification-gated distinction and recovery/retry guidance.
- Outbound Email Sending only. Inbound email routing (`email()` handlers) is a different platform feature and is intentionally out of scope.
- The UI entry points (`@tomny-dev/uzi`) never import this module; `scripts/verify-client-boundary.mjs` and `scripts/verify-ui-only-consumer.mjs` enforce the split.
- Integration coverage stays self-contained: native isolated workerd/Miniflare runs with the real `send_email` binding capture successful deliveries and exercise missing-binding, rejected-delivery and invalid-sender failures, plus a packed consumer that installs nothing else.