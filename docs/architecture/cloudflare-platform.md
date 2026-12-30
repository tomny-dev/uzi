# Uzi full-stack platform: Cloudflare integration

Tracking issue: [#119](https://github.com/tomny-dev/uzi/issues/119).

## Current repository audit (December 2026 update)

- The consolidated `@tomny-dev/uzi` package (first stable consolidated release: `0.21.0`) is the single public package surface: React UI entry points, `/server` and `/utils`, plus the consolidated `/cloudflare`, `/ai`, `/auth` and `/email` subpaths compiled from the isolated workspaces into the root published `dist/`. Its client boundary is verified by `scripts/verify-client-boundary.mjs`.
- `packages/ai` is a private, server-only implementation workspace compiled into `@tomny-dev/uzi/ai`. Standalone publishing is retired after the known consumer migrations; previously published versions remain available.
- `packages/cloudflare` remains a private implementation workspace compiled into `@tomny-dev/uzi/cloudflare`; it has no separate publication.
- `packages/auth` and `packages/email` are private, optional server-side implementation workspaces. They ship through `/auth` and `/email` in the same root package, not separate publications.
- The root `pnpm-workspace.yaml` includes `packages/*`; an additional package does not require a separate repository or root dependency.
- Existing CI builds the UI and all four platform modules on Node 24. Release Please handles the single Uzi package; all four implementation workspaces are private.
- A server-only platform integration must not be added to the UI entrypoint, `/server` export, or Vite UI build without a specific compatibility review.

## Decision

Keep the **platform source in this repository**, while preserving package/runtime boundaries. Per the owner decision of December 9, 2026, the public surface is consolidated: one `@tomny-dev/uzi` package and release pipeline expose the optional platform subpaths with one stable version. This supersedes the earlier separate Cloudflare publication plan and PR #152. All four platform implementation workspaces are `private: true`. Standalone AI publishing is retired; historical registry releases are retained without unpublishing or rewriting them. No standalone platform repository or framework replacement.

### Responsibilities

| Uzi platform owns | Application owns |
| --- | --- |
| Generic Worker helpers and typed binding access | Cloudflare resource creation, binding identifiers and secrets |
| API error contract and reusable integration conventions | App routing, business logic, authentication and authorization policy |
| D1 access conventions | D1 schema, migrations, transactional requirements and query design |
| Shared workflow templates and validation conventions | Environment approvals, deployment credentials, per-app rollout and recovery |
| A small optional starter example | Production app customization and deployment |

Cloudflare is the **default for new full-stack apps**, not a requirement of `@tomny-dev/uzi` UI consumers. Prefer Workers with Static Assets for new apps; do not migrate existing Pages projects as part of this foundation.

## Module boundaries and rollout

1. **Foundation (merged #120):** `@tomny-dev/cloudflare` workspace, `requireD1`, `apiError`, tests and documentation. It stays `private: true`; its public surface is the consolidated `@tomny-dev/uzi/cloudflare` subpath.
2. **First example (merged #123):** the React/Vite + Worker + D1 example and app-owned migration live in this monorepo and consume the consolidated subpath exports. Real remote demo deployment is delivered; released-package consumer validation remains a separate gate.
3. **Reusable workflows (merged #123; hardening in progress):** reusable `workflow_call` quality and deployment workflows are available. Deploy verification must include required app scripts, a fresh local migration run, protected-environment resource identity checks and a smoke test; use GitHub-hosted runners (`ubuntu-24.04`) for public Uzi CI, especially untrusted pull requests. Never expose private self-hosted Coolify runners to public Uzi workflows; private downstream repositories may independently use their own approved runners. Keep one deploy owner, honor least-privilege permissions and avoid `actions/upload-artifact`.
4. **Publication:** the consolidated subpaths ship through the existing Uzi Release Please workflow with one version; no platform implementation workspace publishes separately. Package upgrades require downstream CI and deploy; reusable workflow references have a separate versioning lifecycle.
5. **Optional integrations (deferred):** R2, Queues, cron and Cloudflare Workflows only when validated by a concrete application need; the optional AI, auth and email integrations are already implemented.

## Supported package entry points and compatibility

| Entry point | Public API | Runtime / compatibility |
| --- | --- | --- |
| `@tomny-dev/uzi` | root React components (including auth UI and AIChat), `/server` theme script, `/utils` class-name helper, `/styles.css` | React 18/19 peer range; ESM and CommonJS JS exports; no Worker or server AI harness code in the UI bundle |
| `@tomny-dev/uzi/cloudflare` | root Worker helpers, binding types and error contract; see [package API](../../packages/cloudflare/README.md) | Server-only ESM subpath of the same published package and version; application owns generated bindings and authorization; no AI SDK dependency |
| `@tomny-dev/uzi/ai` | root server-side harness, evidence and opt-in search helpers; see [package API](../../packages/ai/README.md) | Server-only ESM subpath of the same published package and version; AI SDK 7 is an **optional** peer (`ai` ^7.0.159); never import it into client UI |
| `@tomny-dev/uzi/auth` | `createAuth`, `buildUziAuthOptions`, `getSession`, `requireSession` and configuration/session errors; see [authentication guide](../guides/authentication.md) | Server-only ESM; application injects its pinned Better Auth factory and owns database, migrations, credentials, origins and authorization; no Better Auth runtime dependency shipped |
| `@tomny-dev/uzi/email` | `createEmailTransport`, `buildVerificationEmail`, `buildPasswordResetEmail`, `createAuthEmailCallbacks` and typed errors; see [transactional email guide](../guides/transactional-email.md) | Server-only ESM; application injects its own outbound Email Sending binding; no provider SDK, inbound routing or automatic retries |
| `@tomny-dev/ai` (retired) | Historical standalone releases only | Existing registry versions retained; migrate to `@tomny-dev/uzi/ai` for maintained releases |

The package export maps and published declarations define the supported import surface; internal source paths and generated filenames are not public APIs. Preserve the documented client/server split. The `/cloudflare`, `/ai`, `/auth` and `/email` entry points support ESM imports only, not CommonJS `require()`; the existing dual-format UI, `/server` and `/utils` exports remain unchanged. CI checks a dependency-free extracted archive to prove the Cloudflare subpath works without the AI SDK and the AI subpath requires it. The independent UI consumer does not declare the AI peer directly, but the existing assistant UI dependencies may install the SDK transitively. Its SSR and browser build verify the server-only platform code stays outside the UI bundle. A separate packed consumer declares the AI SDK peer explicitly and verifies the AI subpath; full-stack candidate checks run the example Worker from the packed archive. Separate packed auth and email consumers verify the optional surfaces with a pinned Better Auth install and without a provider SDK, respectively. Auth integration also exercises disposable local D1 and OpenNext/Worker fixtures; email integration exercises simulated outbound binding sends. These checks do not certify live providers, actual email delivery or application authorization. A private workspace or candidate tarball is not a published version.

Version changes follow the single Uzi release process for the consolidated surface. Fixes preserve the public surface; additive APIs use the project's minor-release convention; removals or incompatible changes require an explicit breaking-change decision, migration instructions and downstream compatibility review. During 0.x development do not assume a minor upgrade is automatically safe. Review exact package pins and the consumer's peer/runtime requirements, freeze its own lockfile, and run its tests/build and appropriate staging checks before rollout. Keep reusable workflow references pinned to a reviewed revision and update them independently from dependencies. Revert an incompatible package/workflow change to the previous verified pins; Worker rollback does not undo D1 migrations.

## Non-goals

- Duplicating Cloudflare's native D1 API or wrapping arbitrary SQL in a new ORM.
- Adding required `wrangler`, Cloudflare Workers runtime or React dependencies to all Uzi consumers.
- Introducing multiple repos or a large generator prior to the working example.
- Migrating all downstream applications or changing Uzi's current UI publishing path in one PR.

## Validation checklist

- `pnpm --filter @tomny-dev/cloudflare lint`
- `pnpm --filter @tomny-dev/cloudflare test`
- `pnpm --filter @tomny-dev/cloudflare build`
- `pnpm --filter @tomny-dev/ai lint`, `test`, `build`
- `pnpm --filter @tomny-dev/auth lint`, `test`, `build`
- `pnpm --filter @tomny-dev/email lint`, `test`, `build`
- Full repository typecheck, tests and UI/client-boundary build. The platform build cleans generated workspace `dist/` directories before compiling; after a failed or interrupted build, rerun the full build successfully before using or packing its outputs.
- Consumer validation before root package publication
- CI packs the consolidated archive outside the monorepo and checks its declarations and imports for the platform modules: the Cloudflare Worker/D1 consumer path (`scripts/test-cloudflare-package.mjs`, staged into the actual Worker runtime), the AI consumer path with the AI SDK peer (`scripts/verify-ai-consumer.mjs`), and the dependency-free archive plus UI-only browser/SSR boundary without a direct AI peer declaration (`scripts/verify-ui-only-consumer.mjs`). The auth and email paths have dedicated packed consumer checks (`scripts/verify-auth-consumer.mjs`, `scripts/verify-email-consumer.mjs`) and independent integration fixtures. The standalone starter export is exercised with the candidate tarball and, after publication, with the released version pin. These local checks are not remote deployment or downstream adoption.

### Published-package acceptance

After an owner-approved stable release, use the read-only **Released consumer acceptance** workflow with the exact version (not a dist-tag or a range). It runs on a GitHub-hosted runner without deployment credentials, downloads the actual registry archive, verifies its SHA-512 against registry metadata, and runs independent consumer fixtures. The standalone starter is installed from its exact registry dependency with a frozen consumer lockfile and uses only loopback Worker/D1 resources. UI/SSR, AI, auth and email fixtures install the downloaded archive for versions supporting those subpaths; no local package build is substituted. Auth is required from 0.23.0 and email from 0.24.0; missing expected exports are failures, not reasons to skip a fixture.

For local reproduction of the current workflow default on Linux with Node 24 and pnpm:

```bash
export WRANGLER_SEND_METRICS=false
pnpm install --frozen-lockfile
node --test scripts/check-consumer-release.mjs
node scripts/verify-cloudflare-starter-consumer.mjs --released 0.25.0
node scripts/verify-ui-only-consumer.mjs --released 0.25.0
node scripts/verify-ai-consumer.mjs --released 0.25.0
node scripts/verify-auth-consumer.mjs --released 0.25.0
node scripts/verify-email-consumer.mjs --released 0.25.0
```

For a historical exact-version override, use the same version in every command and omit only fixtures for subpaths not yet introduced (for example, omit auth and email for 0.22.0). The email fixture uses simulated binding sends; it does not send real email or prove provider delivery.

Record the version, registry integrity and actual results. This is separate from candidate CI, remote deployment and downstream workflow adoption.

## Delivery safety and rollout checkpoints (2026-11-17)

- Reusable deployment requires a protected GitHub environment whose `CLOUDFLARE_WORKER_NAME`, `CLOUDFLARE_D1_DATABASE_ID`, and `CLOUDFLARE_SMOKE_URL` variables match the app's selected Wrangler configuration. Staging/production should have distinct top-level configs and physical resources, or one config with distinct explicitly named env blocks selected through `wrangler_environment`; that selection must be identical for local migration, identity validation, remote migration and deploy, and the selected block must declare its own Worker name and D1 binding. Never infer that changing GitHub environment automatically changes Wrangler's D1 bindings. The reusable deployment workflow supports exactly one D1 binding in the selected configuration because its protected environment supplies one expected database identity. Additional D1 bindings require an application-owned deployment path that independently verifies every binding; this guard is not a general validator of other Cloudflare resources.
- The protected deploy job runs **only after app tests/build and a disposable local D1 migration check**, rejects missing, mismatched or placeholder configuration before remote writes, applies remote migrations, deploys the Worker, and runs an HTTPS health check. A caller whose own reviewed quality gate already owns app tests may skip only the duplicate in-workflow quality gate (`quality_validated_by_caller`); migration, identity, build, health and smoke validation are never optional. The HTTPS probe is mandatory and uses no application-specific authentication. Private applications require an explicitly approved, narrowly scoped health path; do not weaken private-route access to accommodate it. Changes to already-applied remote DB migrations require an explicit recovery plan.
- The isolated Cloudflare demo deploys from protected `main` push CI after successful quality checks; the separate manual demo workflow remains main-only. Ordinary public PR CI must not receive Cloudflare credentials or access to private Coolify runners.
- The example remains in-repository and `packages/cloudflare` stays an unpublished private workspace; its public contract is the consolidated `@tomny-dev/uzi/cloudflare` subpath. No claim of production readiness is made by TypeScript or package build checks alone.
- Wrangler is pinned to a reviewed exact version in the reusable workflows while this package is a private workspace; migrate to a project-locked Wrangler devDependency for a standalone starter without breaking frozen-lockfile CI.

## Adopting quality independently of deployment

Use one job calling `tomny-dev/uzi/.github/workflows/cloudflare-quality.yml@<reviewed full commit SHA>`
in place of the app's equivalent checks. Pin the npm dependency separately. Only
grant `contents: read` and never forward secrets. The job checks out the
caller, installs the frozen root workspace and runs the app's optional lint and
format checks plus mandatory typecheck, test and build. Keep test selection in
the app's scripts. Pass matching `pnpm_version` and `node_version` inputs and
set `audit_high: true` to enforce a high-severity workspace audit.

The reusable workflow runs on GitHub-hosted Ubuntu. For self-hosted pools,
especially across GitHub owners, keep runner selection in the caller and use
the equivalent composite action as the first step (it includes checkout).
Pin the action to a reviewed full commit. Restrict the job to trusted events
and isolated Linux runners with no ambient credentials. Never run public PRs
on a private pool. A busy pool queues the job without hosted fallback.

```yaml
quality:
  if: github.event.repository.private && (github.event_name == 'push' || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository))
  runs-on: [self-hosted, coolify]
  permissions:
    contents: read
  timeout-minutes: 20
  steps:
    - uses: tomny-dev/uzi/.github/actions/cloudflare-quality@<reviewed full commit SHA>
      with:
        app_directory: apps/web
        pnpm_version: "11.17.0"
        audit_high: "true"
```

The workflow is the source of truth. Run `node scripts/sync-cloudflare-quality.mjs`
after editing it. The deployment gate test checks the generated action for drift.
Both forms create a new migration state directory and remove it on exit.

For a named Worker, set `verify_d1_migrations: true`, `app_directory`,
`database_binding` and `wrangler_environment` to match the intended deployment.
Use `wrangler_version: workspace` with an exact root Wrangler devDependency
and a frozen lockfile, or supply a reviewed exact version for pnpm dlx.
This checks local migrations on a fresh runner. Keep a same-run success
dependency before remote operations. Never let a skipped check unlock deployment.

Apps with coordinated services or custom secret provisioning retain one
app-owned remote job sequence. Verify the effective branch policy, credential
scope and target identities before rollout. Require local checks, migration
success, deployment and live smoke evidence for the same revision. Roll back
a workflow by reverting the caller pin and any associated script changes.
Worker rollback cannot undo D1 changes. Keep schema changes backward compatible
or plan an explicit recovery migration.

### Caller-owned runner actions

Reference `tomny-dev/uzi/.github/actions/<name>@<reviewed-full-commit-sha>` in a step. The caller selects a trusted runner, checkout, permissions, concurrency and protected environment. Check out the exact event revision before setup. Keep private runners inaccessible to public PRs. Use Node 24 on Linux. These actions require no npm release.

| Action | Contract |
| --- | --- |
| setup-pnpm | Set `node_version` as needed. Uses the root packageManager for pnpm and a frozen install or `manager: npm` for npm ci. |
| verify-d1-migrations | Set `directory`, optional `config`, `binding` and `environment`. Runs the installed Wrangler against disposable local state without Cloudflare credentials. |
| deployment-freshness | Pass one Git pathspec per line in `paths`. Requires fetch access to `branch` (default main). Gate every following release step on the string output `deploy == 'true'`. Comparison errors fail the job. |
| cloudflare-deploy | After caller-owned build, resource checks and migrations, select `tool` (wrangler or opennext), `directory`, optional `config`, `environment` and `branch`. For trusted push or dispatch only. Uses workspace binaries. Pass verify_worker to require an exact active version and 100% traffic before smoke testing. |
| cloudflare-preview | Recheck live open PR head and base before this step. Prepare a preview-safe config, absolute pinned Wrangler `cli` supporting named previews and output reports, `worker`, account `subdomain`, and a new `marker` path inside the built assets. Probe both the returned `url` and the file matching `revision` before publishing. |
| cloudflare-preview-cleanup | From trusted pull_request_target closed events only, with no checkout, supply `worker` and GH_TOKEN with PR read access. Serialize with uploads using a per-PR queue that retains pending cleanup. Install cleanup on the base branch before enabling uploads. |
| deployment-smoke-test | Provide a trusted HTTPS `url`, optional `status` and optional `json` object of required top-level values. Anonymous GET only. Redirects fail. Keep app-specific readiness checks in callers. |

For Cloudflare mutations pass CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN only in step env. For preview and deploy, list application environment names in `secret_names` separated by spaces. The CLI receives a temporary JSON file removed on exit. Deploy also supports non-secret `numeric_vars` names. Keep all names and paths in trusted workflow code. Never pass raw PR content as action inputs. Test with `node --test scripts/test-runner-actions.mjs` using synthetic credentials and local fixtures.
