# Uzi Cloudflare Worker + D1 example

This is a **working in-repository example**, not yet a copy-and-paste standalone template. It consumes the single consolidated `@tomny-dev/uzi` package: UI from the package root and Worker helpers from the `@tomny-dev/uzi/cloudflare` subpath, through `workspace:*` inside this repository. Export it as a standalone app to replace workspace links with one exact released Uzi version pin.

## Standalone source export

After the consolidated Uzi package has published a compatible release, export this example into a new directory outside the workspace with one exact version pin:

```bash
node scripts/export-cloudflare-starter.mjs ../my-app <exact-uzi-version>
```

The exporter pins the single `@tomny-dev/uzi` version and Wrangler, copies only source and migration files, and generates a local-only D1 configuration. Follow the exported README to install and lock dependencies. CI also exercises the exported source in a separate directory with the built consolidated candidate tarball, generates and freezes an independent consumer lockfile, typechecks, tests, builds and applies the local D1 migration. This is pre-publication compatibility evidence, not a registry installation or real downstream deployment.

## Local development

From the Uzi repository root, install with `pnpm install --frozen-lockfile`, then:

1. Build the consolidated package with `pnpm build` (compiles the UI, server modules and both platform modules into the root `dist/`).
2. Replace the Worker name and D1 database ID/name placeholders in `wrangler.jsonc` after provisioning a dedicated D1 database. **Never use an existing production database for the example.** For local-only work, use a valid isolated D1 configuration; the ID is required by the config.
3. Run `pnpm --dir examples/cloudflare-app db:local` to apply the sample migration to local D1.
4. Run `pnpm --dir examples/cloudflare-app dev` to build the frontend. Run `pnpm --dir examples/cloudflare-app build`, then `cd examples/cloudflare-app && pnpm dlx wrangler@4.163.0 dev` to serve the static assets and API together.
5. Run `pnpm --dir examples/cloudflare-app typecheck` and `pnpm --dir examples/cloudflare-app test` to verify Worker API behavior (requires the built consolidated package).

The Vite development server alone does **not** provide the Worker API; use `wrangler dev` for end-to-end local testing. The `wrangler@4.163.0` version is intentionally fixed in this example and its workflow templates; when moving the starter into a standalone app, install Wrangler as a devDependency with a lockfile and use `pnpm exec wrangler`.

For public Uzi CI, `scripts/prepare-cloudflare-demo.mjs` supplies a disposable synthetic local D1 configuration, then tests the migration using `--local --persist-to`. No production credentials are used. CI then starts Wrangler's local Worker runtime on `127.0.0.1:8787` with the same disposable D1 state and runs `node scripts/smoke-cloudflare-demo.mjs --local` to verify the built frontend, health endpoint, seeded D1 query, no-store response and unknown API route. The local smoke does not validate a production upgrade, or a successful remote deployment. The CI smoke now runs the packed Cloudflare package inside workerd in an isolated consumer.

### Verify actual released packages

After the exact stable consolidated Uzi version has been published, use the same independent consumer validation as candidate CI, but leave the exported dependency pin intact:

```bash
node scripts/verify-cloudflare-starter-consumer.mjs --released <exact-uzi-version>
```

Run on Linux with Node 24 and the repository's pnpm version. The released mode installs from the public npm registry, checks an independent frozen lockfile and the installed package identity, builds and tests the exported app, applies a disposable local D1 migration, and runs loopback Worker smoke tests. It does not publish, access remote D1 or deploy. Use a credential-free environment; failure to resolve the version is a failed verification, not a reason to substitute local tarballs. Without arguments the existing candidate-tarball CI path remains unchanged. A passing candidate test does not establish released-package or downstream adoption acceptance.

## Production deployment

Provision separate staging/production D1 databases and Worker names. Copy the example into the application repository only after the consolidated Uzi package release is published and the workspace references are replaced with that exact version pin. Use the reusable workflow `.github/workflows/cloudflare-deploy.yml` from a **private application repository**, referencing a reviewed version of Uzi. Configure a protected GitHub environment named `production` and store `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` in that environment.

The deployment workflow runs **typecheck, test, build and optional lint/format:check scripts, then local D1 migration verification** before the protected deployment job. The protected job rebuilds, compares Worker name and D1 database ID against GitHub **environment variables**, applies remote migrations and deploys only when the resources match, then runs an HTTPS health check. The HTTPS health check is mandatory and requires no application-specific credential. For a private perimeter, explicitly approve a narrowly scoped credential-free health route before enabling deployment; keep all other routes protected. If policy requires authentication on every route, do not enable this caller until a supported native access mechanism is available.

In each GitHub protected environment (for example `production` or `staging`), configure:

- Variables: `CLOUDFLARE_WORKER_NAME`, `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_SMOKE_URL` (a public HTTPS health endpoint that returns 2xx).
- Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` stored in the **selected protected environment**, scoped to the intended Cloudflare account. The caller must explicitly map both secret names as shown below, even if their values exist only in the environment. The called deploy job selects that environment; its secret values take precedence.
- Restrict branches, require reviewers where available, and use a **different Worker and database** for each environment.

The app must provide a `build` script, plus `typecheck` and `test` scripts unless the caller's own reviewed quality gate is the single quality owner for the app (`quality_validated_by_caller`), and a `wrangler.jsonc` or alternate `wrangler_config` file whose **Worker name and D1 binding** match that environment's variables. Use distinct top-level config files for distinct environments, or pass `wrangler_environment` to select an explicit named env block; the selected block must declare its own Worker name and D1 binding, and the same selection drives local migration, identity validation, remote migration and deploy. An absent, mismatched or placeholder resource identity causes a failure **before remote writes**. The default `wrangler_version` is pinned to `4.163.0`; downstream consumers can explicitly override it and should move to lockfile-managed Wrangler when practical.

Remote D1 migrations run **before** Worker deployment and **cannot be rolled back by reverting Worker code**. Use backward-compatible expand/contract migrations and make a recovery plan. The local migration check uses a fresh database and does not replace staged upgrade tests. This workflow does not provision resources, manage app secrets, or generate identifiers.

### Isolated public demo deployment

The example uses its own committed `wrangler.demo.jsonc`, dedicated demo-only Worker and D1 database, and the same reusable deployment workflow as downstream applications. Successful main-branch push CI calls the reusable workflow at the same commit; manual recovery is available through **Actions → Cloudflare demo deployment → Run workflow** on main. PR jobs do not deploy.

Configure **Settings → Environments → uzi-demo** with main-only deployment restrictions, applicable reviewer protection and the following environment variables:

- `CLOUDFLARE_WORKER_NAME`: `uzi-demo-platform`
- `CLOUDFLARE_D1_DATABASE_ID`: the UUID in `wrangler.demo.jsonc`
- `CLOUDFLARE_SMOKE_URL`: `https://uzi-demo-platform.tmyngu11.workers.dev/api/health`

Set environment-only secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for the intended account. Both demo callers explicitly map these names; no repository-level copies are needed. Use least-privilege credentials and dedicated demo resources; never reuse production data. The protected job verifies committed resource identities and demo naming/URL constraints before remote writes. Missing or mismatched configuration fails closed. Local CI still uses the separate synthetic template and disposable D1. Database migration cannot be rolled back by reverting the Worker.

Use `/api/health` for deployment checks rather than the homepage. The shared workflow uses curl's bounded native retries for transient server/network failures, requires HTTP 2xx without redirects, and fails on persistent or unexpected responses (including 404). The demo accepts the previous root URL for migration compatibility; change it to `/api/health`. The application-specific smoke script separately checks the frontend and seeded database record.

The shared workflow builds workspace dependencies for this in-repo example and runs its existing frontend, Worker health and seeded D1 smoke script after deployment. Downstream apps can optionally supply a repository-relative Node smoke script; it receives the standard Worker name and smoke URL, not deployment credentials. Normal standalone consumers do not need workspace dependency builds. No live deployment is established until these smoke checks pass.

## Reusable workflow callers

A downstream app can add workflow callers pointing at a **reviewed immutable commit SHA** of Uzi (replace `<PINNED_UZI_SHA>`):

```yaml
# .github/workflows/quality.yml
name: Cloudflare quality
on: [pull_request]
permissions:
  contents: read
jobs:
  quality:
    uses: tomny-dev/uzi/.github/workflows/cloudflare-quality.yml@<PINNED_UZI_SHA>
    with:
      app_directory: .
      pnpm_version: '10.0.0' # Match the downstream caller's packageManager version
      verify_d1_migrations: true
      database_binding: DB
```

```yaml
# .github/workflows/deploy.yml
name: Deploy
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  deploy:
    uses: tomny-dev/uzi/.github/workflows/cloudflare-deploy.yml@<PINNED_UZI_SHA>
    secrets:
      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
    with:
      app_directory: .
      database_binding: DB
      environment_name: production
      pnpm_version: '10.0.0' # Match the downstream caller's packageManager version
      deploy_ref: refs/heads/main
```

The reusable deploy workflow accepts **environment-only** Cloudflare credentials. Both names must be explicitly mapped by callers and are required by `workflow_call`; this checks the mapping, not the value. The selected protected environment supplies the actual values. Do not add duplicate repository-level credentials. The protected deploy job checks that both credentials exist before remote writes. Keep production Cloudflare secrets out of repository/org secrets and restrict the selected GitHub environment to protected deployment refs.

Both reusable workflows require `pnpm_version` because `pnpm/action-setup` otherwise depends on an optional caller `packageManager` field. Set it to the pnpm version supported by the downstream lockfile (for example, `10.0.0` for a pnpm 10 app); the workflow does not impose Uzi's own pnpm version on consumers. Reuse the caller's existing locked setup and reviewed toolchain pins (`wrangler_version`) instead of forcing package-manager upgrades.

The deploy workflow's optional inputs keep existing callers backward compatible:

- `wrangler_environment`: an explicit named Wrangler env block, selected consistently for local migration, identity validation, remote migration and deploy. The selected block must declare its own Worker name and D1 binding; Wrangler does not fall back to top-level D1 bindings for `--env` commands.
- `quality_validated_by_caller`: set only when the caller's own reviewed quality gate (for example a self-hosted Quality job on the same commit) already runs the app's typecheck, tests and lint, keeping one quality owner instead of duplicating suites inside deployment verification. It skips only that duplicate gate; local migration, identity validation, build, health and smoke checks always run.

Configure protected GitHub environments with required reviewers, restricted deployment branches, least-privileged Cloudflare credentials, and the three required environment variables above. Pull requests never receive deployment secrets. The reusable deploy workflow now runs its own verification job and will not start remote writes unless that job passes. Reusable workflows run on **GitHub-hosted** `ubuntu-24.04`, even when called from a private repository; they never run on personal Coolify infrastructure.

Before using the deployment workflow, provision and bind **the correct database for each environment**. The workflow targets the configured D1 binding in the explicitly selected config file and verifies the expected database ID and Worker name against protected environment variables. Without `wrangler_environment`, give staging and production separate top-level configs and resource IDs. With it, the workflow selects the named env block for **local migration, identity validation, remote migration and deploy**, and rejects a missing env block, an identity that exists only in the top-level config, or placeholder values before remote writes.

### One quality gate for a downstream app

If the app already has a Quality job, reuse it instead of running another full
test suite inside the deployment workflow. The deployment caller must depend
on the successful Quality job **in the same workflow run and on the same
commit**. Do not use a previous run's status, `always()`, or
`continue-on-error` to bypass this dependency.

This complete example uses the reusable quality job as that single owner.
A repository with its own equivalent Quality job can replace just the
`quality` job below. Replace both SHA placeholders with reviewed immutable
workflow revisions; use the app's actual package-manager and Wrangler pins.
The example assumes an explicitly declared `env.staging` Wrangler block
with its own Worker name and DB binding. Configure the matching protected
GitHub environment before enabling this caller.

```yaml
name: Quality and staging delivery
on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  quality:
    uses: tomny-dev/uzi/.github/workflows/cloudflare-quality.yml@<PINNED_UZI_SHA>
    with:
      app_directory: .
      pnpm_version: '10.0.0'
      wrangler_version: '4.163.0'
      database_binding: DB
      wrangler_environment: staging
      verify_d1_migrations: true
  deploy:
    needs: quality
    if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')
    uses: tomny-dev/uzi/.github/workflows/cloudflare-deploy.yml@<PINNED_UZI_SHA>
    secrets:
      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
    with:
      app_directory: .
      pnpm_version: '10.0.0'
      wrangler_version: '4.163.0'
      database_binding: DB
      environment_name: staging
      wrangler_environment: staging
      deploy_ref: refs/heads/main
      quality_validated_by_caller: true
```

PRs run quality and local migration checks without deployment secrets. Main
delivery waits for Quality, and the called deploy workflow still verifies a
fresh local migration, rebuilds, verifies the selected resource identities,
and performs mandatory HTTPS health validation. Repeating the local migration
on delivery is deliberate; it does not repeat the full quality suite.

### Update or roll back a consumer

Treat the npm package and reusable workflow as two independently reviewed pins.

1. **Package:** select an exact published version, review its changelog, public
   entry points and peer requirements, then run
   `pnpm add --save-exact @tomny-dev/uzi@<version>` in the app directory. Commit
   the dependency and updated consumer lockfile together. Run a frozen install,
   the app's typecheck/tests/build and isolated local Worker/D1 checks. For an
   AI consumer, verify the compatible optional AI SDK peer separately.
2. **Workflow:** compare the currently pinned and proposed immutable SHAs,
   including `workflow_call` inputs/secrets and migration/resource guards.
   Review the caller's Quality dependency, ref filter and explicit Wrangler
   environment. Keep the package pin unchanged for a workflow-only update.
   The older `CLOUDFLARE_HEALTH_TOKEN` input was removed in
   [#157](https://github.com/tomny-dev/uzi/pull/157); remove its mapping when
   moving to a workflow revision without that input. Do not change the
   perimeter or credentials automatically. If an approved credential-free
   health route is unavailable, keep delivery disabled.
3. **Validate:** record the exact npm version, workflow SHA, consumer commit,
   frozen-lockfile test results and applicable isolated deployment/smoke
   evidence. Confirm the environment restrictions, dedicated Worker and
   database identities and approved health endpoint before any authorized
   remote delivery. Local tests alone do not establish remote acceptance.
4. **Recover:** before deployment, revert an incompatible update to the last
   verified package/lockfile or workflow SHA independently and repeat Quality.
   After deployment, use the application's authorized Worker rollback or
   redeployment procedure and rerun smoke checks. A reverted Worker or
   dependency pin **does not undo a remote D1 migration**. Verify schema
   compatibility with the old code and use an approved database recovery plan
   if needed. Never apply an automatic down migration or reuse a production
   database for validation.

## Shared application conventions

- Use the released `@tomny-dev/uzi/cloudflare` ESM entry point for application JSON errors: `apiError(status, code, message, headers?)` returns `{ error: { code, message } }` and sets `Cache-Control: no-store`. Keep stable application-owned machine codes and safe user-facing messages. Protocol-specific APIs (for example OpenAI-compatible inference) retain their required response schemas; do not wrap them with this helper.
- Use GET `/api/health` for basic readiness of the Worker; keep dependency-specific checks and authenticated functional smoke tests separate. Never expose secrets, internal identities or private data in health responses.
- Keep one quality owner per application. Prefer an existing repository quality gate where it already covers the app; use a pinned reusable quality workflow when it replaces real duplication. Do not duplicate provider or monorepo test suites.
- Each deployment owns a dedicated Worker, D1 binding, protected environment and explicit reviewed Wrangler configuration. Never weaken identity checks, migration ordering, branch protections or authenticated access to make shared automation fit.
