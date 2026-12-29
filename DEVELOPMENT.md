# Development

## Commands

Use Node 24 LTS for local development and CI parity.

```bash
pnpm install
pnpm dev    # watch mode
pnpm build  # production build
pnpm lint   # type check
pnpm test   # unit tests
```

## Local development against a consumer app

`uzi` is intended to be developed locally against real consumer apps before publishing. Use a `file:` dependency rather than `pnpm link` to avoid peer dependency resolution issues with `react` and `react-dom`.

1. In this repo, install and build the complete package:

```bash
pnpm install --frozen-lockfile
pnpm build
```

`pnpm build` produces the UI, `/server`, `/utils`, `/cloudflare`, `/ai`, `/auth`, `/email`, and TypeScript declarations. `pnpm dev` is a UI-only Vite watch build: it clears the root `dist/` when it starts and does not regenerate the other entry points or declarations. Use Storybook or the UI watch build for component-only work, but stop the watcher before running a full build. Do not run both against the same output directory.

2. In the consumer app, point the dependency at the local repo:

```json
{
  "dependencies": {
    "@tomny-dev/uzi": "file:../../../uzi"
  }
}
```

3. In the consumer app, reinstall and restart the dev server:

```bash
pnpm install
```

4. After editing Uzi, stop any Uzi watch build, rerun `pnpm build` in Uzi, then reinstall the local dependency in the consumer and restart its development server. A `file:` installation is not a guarantee that generated files are refreshed automatically. If the build fails, fix it and complete a fresh full build before testing the consumer.

5. To return to the published npm version, replace the `file:` path with an exact published version and reinstall, updating the consumer lockfile. Do not commit machine-specific `file:` paths to a release branch.

For Worker/D1 changes, follow the [Cloudflare example's local development and test instructions](examples/cloudflare-app/README.md#local-development). Use isolated local D1 resources; a UI watch build or Vite server alone is not a complete Worker/D1 integration test.

### Next.js note

Some Next.js apps may need to transpile the linked package explicitly:

```js
// next.config.js
module.exports = {
  transpilePackages: ["@tomny-dev/uzi"],
};
```

## Adding a component

1. Create `src/components/<name>/<Name>.tsx` and `<name>.module.css`
2. Add `"use client";` at the top of any component that uses React hooks
3. Export from `src/index.ts`

### Choose the right base

Before building a new component, decide whether it should be native HTML, Radix-backed, or a higher-level `uzi` composition.

- Use native HTML for simple controls like text inputs and labels.
- Use Radix for interaction-heavy primitives such as dialogs, menus, popovers, toasts, and custom selects.
- Use `uzi` itself for styling, tokens, and app templates like shells, nav, and headers.

Avoid introducing new bespoke low-level widgets unless native HTML and Radix both clearly fail the use case.

## Pre-publish verification

```bash
pnpm build
pnpm pack
```

Install the generated tarball in a consumer app to verify exports, CSS, and packaging before publishing.

## Preview builds for pull requests

Ready-for-review pull requests from this repository publish preview builds to npm under a PR-specific dist-tag without touching `latest`.

Example install command for PR `123`:

```bash
pnpm add @tomny-dev/uzi@pr-123
```

Each workflow run also publishes a new exact prerelease version for that PR and posts both install commands back onto the PR:

- `@pr-123` tracks the latest preview build for PR 123
- `@0.x.y-pr.123.<run>.<attempt>.<sha>` pins one exact build

## Publishing

Versioning and stable npm publishing are managed by Release Please:

1. Merge feature and fix PRs into `main` using Conventional Commit titles such as `fix: constrain modal height` or `feat: add auth card`.
2. The release workflow opens or updates a Release Please PR that bumps `package.json`, updates `CHANGELOG.md`, and advances `.release-please-manifest.json`.
3. Every push to `main` also synchronizes the open release PR with the latest main revision, including non-release commits. Merge only after current CI passes.
4. Merge the Release Please PR to create the `uzi-vX.Y.Z` tag and GitHub release. The release workflow validates and publishes the exact tagged revision to npm.
5. If publishing fails, rerun the failed publish job or manually run Release on `main` with `publish_current_version` enabled. Recovery uses the tag for the current manifest version, never unreleased main code, and skips versions already present on npm.

PR titles and squash/merge commit titles matter because the squash title usually becomes the commit subject on `main`. Use `fix: ...` for patch releases and `feat: ...` for minor releases. Do not merge release-worthy changes with titles like `[codex] ...`, `fix modal sizing`, or `update components`.

For unattended release PR CI, configure the repository Actions secret `RELEASE_PLEASE_TOKEN` using a fine-grained personal access token restricted to this repository, with Contents, Issues, Pull requests, and Workflows write access. Without this secret the built-in token is used; GitHub may require manual approval of PR workflows and may reject synchronization involving workflow-file changes. Require the existing CI check and an up-to-date branch in the main branch ruleset to prevent merging stale release PRs.

Stable releases publish with npm provenance. Configure npm Trusted Publishing for the `Release` workflow, or keep a scoped `NPM_TOKEN` repository secret as a fallback. Preview builds continue to use `NPM_TOKEN` because they publish PR-specific prerelease versions.

### Responsive compatibility gate

After a full build run `bash scripts/check-layout.sh` on Linux. This installs the
locked fixture dependencies and Playwright Chromium. With a browser already
installed, run `CHROMIUM_PATH=/path/to/chromium node scripts/layout-check/check.mjs`
after installing fixture dependencies. CI and stable publication require the
packed UI to pass six synthetic consumer patterns (header chat, workspace,
credit badge, search, speed dial and portfolio) on React 18 and 19, in both
themes at 320, 390, 768, 959, 960, 961, 1440 and 1920 CSS pixels. Validate real
product branding, navigation and application state separately in downstream PRs.
