# @tomny-dev/cloudflare (implementation workspace, unpublished)

A **Worker-only** integration workspace maintained within Uzi. The workspace itself stays **private/unpublished**; its public surface is the consolidated `@tomny-dev/uzi/cloudflare` subpath of the single published `@tomny-dev/uzi` package, compiled from this workspace into the root `dist/` by `pnpm build`. It does not change the published UI entry points or require Cloudflare in React clients.

## Initial API

```ts
import { apiError, requireD1 } from "@tomny-dev/uzi/cloudflare";

interface Env {
  DB: D1Database; // from your Cloudflare-generated Worker bindings
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const db = requireD1(env, "DB");
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return apiError(400, "MISSING_ID", "id is required");

    // Bind values; never construct SQL from untrusted input.
    const record = await db.prepare("SELECT id FROM items WHERE id = ?").bind(id).first();
    if (!record) return apiError(404, "NOT_FOUND", "Item not found");
    return Response.json(record);
  },
};
```

## Request utilities

```ts
import { apiError, isSameOrigin, readBoundedJson } from "@tomny-dev/uzi/cloudflare";

if (!isSameOrigin(request)) return apiError(403, "cross_origin", "Forbidden");
const body = await readBoundedJson(request, { maxBytes: 4096 });
if (!body.ok) {
  return body.reason === "payload_too_large"
    ? apiError(413, body.reason, "Request body is too large")
    : apiError(400, body.reason, "Invalid JSON");
}
// body.value is unknown; validate it against the application schema.
```

The parser counts stream bytes, uses strict UTF-8, and returns typed failure reasons without fixing the application's HTTP error contract. It consumes the body once. Choose a positive integer limit per route; callers own media-type validation, schema validation, timeouts and authentication. Origin validation compares the exact serialized Origin header with the request URL and rejects conflicting browser fetch metadata. Missing Origin is rejected by default; use `{ allowMissingOrigin: true }` only for routes whose authenticated direct-client policy permits it. Neither helper authorizes a request.

## Boundaries

- Each app owns D1 database provisioning, schema/migrations, its Worker entrypoint and bindings.
- The shared package provides typed helper APIs and consistent errors; it is not a new ORM, router or authentication provider.
- Never return detailed SQL errors, stack traces, secret values, or sensitive user data through `apiError`.
- Do not import this subpath from browser code. It has no dependencies on React or the UI bundle, and it never requires the optional AI SDK peer.
- Optional R2, Queues, and scheduled/background features will be added only after a concrete consumer needs them.
- `requireD1` validates the presence of a binding; it does not authorize database access.
- This workspace never publishes separately; the consolidated subpath ships with the Uzi package and its single release pipeline.

## Validation

```bash
pnpm --filter @tomny-dev/cloudflare lint
pnpm --filter @tomny-dev/cloudflare test
pnpm --filter @tomny-dev/cloudflare build
pnpm build # compiles this workspace into dist/cloudflare
node scripts/test-cloudflare-package.mjs
```

The last command packs the built consolidated Uzi archive, verifies its identity, SHA-512 integrity and public file allowlist (including both platform modules), and installs it into a temporary consumer outside the monorepo. It checks the `@tomny-dev/uzi/cloudflare` TypeScript declarations and Fetch/D1 helper imports without workspace links. That command alone does not publish or start a Worker. CI also stages the packed example, starts a loopback Worker with disposable local D1, and verifies the exported standalone candidate; these checks do not verify a remote binding or registry release.

See [the platform architecture](../../docs/architecture/cloudflare-platform.md) for the rollout plan.