# @tomny-dev/cloudflare (foundation, unpublished)

A **Worker-only** integration workspace maintained within Uzi. This first slice is deliberately small and **private/unpublished** until the API, CI and release model are validated. It does not change the published UI entry points or require Cloudflare in React clients.

## Initial API

```ts
import { apiError, requireD1 } from "@tomny-dev/cloudflare";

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

## Boundaries

- Each app owns D1 database provisioning, schema/migrations, its Worker entrypoint and bindings.
- The shared package provides typed helper APIs and consistent errors; it is not a new ORM, router or authentication provider.
- Never return detailed SQL errors, stack traces, secret values, or sensitive user data through `apiError`.
- Do not import this package from browser code. It has no dependencies on React or `@tomny-dev/uzi`.
- Optional R2, Queues, and scheduled/background features will be added only after a concrete consumer needs them.
- `requireD1` validates the presence of a binding; it does not authorize database access.
- Publishing remains disabled until the owner approves the public package manifest and registry setup.

## Validation

```bash
pnpm --filter @tomny-dev/cloudflare lint
pnpm --filter @tomny-dev/cloudflare test
pnpm --filter @tomny-dev/cloudflare build
node scripts/test-cloudflare-package.mjs
```

The last command packs the built private workspace, verifies the candidate archive identity, SHA-512 integrity and public file allowlist, and installs it offline into a temporary consumer outside the monorepo. It checks the package's public TypeScript declarations and Fetch/D1 helper imports without workspace links. That command alone does not publish or start a Worker. CI also stages the packed example, starts a loopback Worker with disposable local D1, and verifies the exported standalone candidate; these checks do not verify a remote binding or registry release.

See [the platform architecture](../../docs/architecture/cloudflare-platform.md) for the incremental rollout plan.

## Independent releases

The manual `Release Cloudflare package` workflow (`.github/workflows/cloudflare-release.yml`) is independent of the UI Release Please workflow. It runs only on main, in the protected `npm-cloudflare` environment, on a GitHub-hosted runner. The dispatch version must equal the reviewed stable manifest version. It refuses a private package, verifies the candidate and standalone local Worker, and publishes only the checked Cloudflare archive using npm OIDC. No npm write token is configured.

Before enabling publication, the owner must verify package ownership/availability and licensing, approve a reviewed manifest change to `private: false`, and configure the npm trusted publisher for repository `tomny-dev/uzi`, workflow filename `cloudflare-release.yml`, environment `npm-cloudflare`, with direct publish permission. Restrict that GitHub environment to main and use approval protection where available. If the package is new and registry settings cannot be configured before its first publication, use a separately authorized interactive npm bootstrap with 2FA, then configure OIDC for subsequent versions. Do not add a permanent token or assume the first release has occurred. Use npm CLI 11.5.1+ and Node 24; confirm npm's current trusted publisher setup requirements.

For each subsequent release, review the Cloudflare manifest version and changelog independently of Uzi UI, then dispatch the exact version from main. After publication, run `node scripts/verify-cloudflare-starter-consumer.mjs --released <exact-uzi-version> <exact-cloudflare-version>` in a credential-free Linux environment. Record registry integrity and the released consumer results before downstream adoption. No automatic consumer upgrade or deployment.
