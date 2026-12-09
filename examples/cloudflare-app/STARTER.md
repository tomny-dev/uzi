# Uzi Cloudflare starter

This application owns its Worker, routes and D1 migrations. The exported manifest pins the single consolidated `@tomny-dev/uzi` package and Wrangler. That exact package version must exist in the registry before installation; an export alone is not proof of a released consumer.

## Local development

Use Node 24 and the pnpm version in `package.json`. Run `pnpm install` once to generate the application's own lockfile and commit it. Use `pnpm install --frozen-lockfile` thereafter.

Run `pnpm db:local`, `pnpm typecheck`, `pnpm test`, and `pnpm dev`. The last command builds the frontend and serves the Worker and assets on loopback. The local configuration uses a synthetic D1 ID and never needs Cloudflare credentials. Verify `/api/health` and `/api/items` through the local Worker.

## Staging and production

Create separate real Worker names and D1 databases in each environment. Copy `wrangler.local.jsonc` into distinct staging and production configuration files and replace the synthetic Worker/database names and ID with the appropriate environment-owned resources. Never deploy the local config. Keep credentials out of source.

Use the [reusable Cloudflare workflows](https://github.com/tomny-dev/uzi/blob/main/examples/cloudflare-app/README.md#reusable-workflow-callers) from a reviewed immutable revision, with each environment's config filename and protected GitHub environment. Require successful tests, build and local migration before remote migration. Verify environment resource identity and application health after deployment. Test upgrades against staging before production; Worker rollback does not reverse D1 migrations. Use a backward-compatible migration/recovery plan. Package version updates and workflow revision updates are separate reviewed changes.
