# Uzi email (private implementation workspace)

Optional server-side transactional email for Uzi applications, delivered through the application's **native Cloudflare Email Sending (`send_email`) binding** via an injected typed transport. This package lives in the Uzi repository and ships **no runtime dependency and no provider SDK**; the workspace itself stays `private: true`, and its public surface is the consolidated `@tomny-dev/uzi/email` subpath of the single published `@tomny-dev/uzi` package. This is outbound Email Sending only; inbound email routing is a different Cloudflare product and is out of scope.

The application owns everything delivery-related: the binding name and its allowed sender/destination policy, the verified sender address, branding, action URLs and all secrets. Uzi owns the shared validation, templates, failure surfaces and Better Auth callback wiring.

## Usage in a workspace

```ts
import {
  createUziEmailSender,
  createVerificationEmailCallback,
  createPasswordResetEmailCallback,
  requireEmailBinding,
} from "@tomny-dev/uzi/email";

interface Env {
  EMAIL_SENDING: SendEmail; // your own Cloudflare-generated send_email binding
}

const sender = createUziEmailSender({
  transport: requireEmailBinding(env, "EMAIL_SENDING"), // app-owned binding name
  from: "noreply@example.com", // app-owned verified sender
  branding: { appName: "Example App", supportEmail: "support@example.com" },
});

// Pass straight into createAuth's email callbacks (Better Auth semantics
// preserved: one attempt, typed failures propagate, no implicit retries):
const config = {
  emailVerification: {
    sendVerificationEmail: createVerificationEmailCallback(sender),
  },
  emailAndPassword: {
    enabled: true,
    sendResetPassword: createPasswordResetEmailCallback(sender),
  },
};
```

## Guarantees

- Shared sender/configuration validation with bounded inputs; typed errors name the offending field and never echo values, recipients, tokens, links or message bodies.
- Missing/invalid bindings (`MissingEmailBindingError`) and rejected or failed sends (`UziEmailSendError` with a coarse `reason`) are typed failures; only a resolved send reports `{ delivered: true }`, so delivery is never claimed on rejection.
- Every send is single-attempt: no retry, queueing or automatic duplicate sends anywhere in the module. This module never logs.
- Reusable accessible verification and password-reset templates (plain text plus escaped HTML) with configurable branding and safe trusted URLs (https only; loopback http requires an explicit `allowInsecureLoopback` opt-in).
- Better Auth callback helpers keep the library's call contract; this module makes no changes to any application auth policy.

## Boundaries

- The binding's own sender/destination policy stays authoritative; `requireEmailBinding` only checks the binding's presence and shape.
- Template action URLs must be produced by the application's auth library from its own trusted base URL; the module validates scheme, credentials and bounds but cannot know your origin allowlist.
- Retry and recovery policy stays application-owned; see the [transactional email guide](../../docs/guides/transactional-email.md) for failure behavior and guidance.
- Do not import this subpath from browser code. It has no dependencies on React or the UI bundle.
- This workspace never publishes separately; the consolidated subpath ships with the Uzi package and its single release pipeline.

## Validation

```bash
pnpm --filter @tomny-dev/email lint
pnpm --filter @tomny-dev/email test
pnpm --filter @tomny-dev/email build
```

The package tests include native workerd/Miniflare fixtures that exercise the real `send_email` binding locally: successful delivery, missing binding, binding-policy rejection, invalid sender and template escaping. The local binding simulates delivery and never sends real email.