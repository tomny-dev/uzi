# @tomny-dev/uzi

Rapid-fire React UI components. Ship faster, build more.

Uzi is a reusable React component library for app interfaces, with design tokens, accessible interaction primitives, application layouts, and AI chat components.

## Install

```bash
pnpm add @tomny-dev/uzi
```

Uzi supports React 18 and 19 and uses CSS modules internally; Tailwind is not required.

## Quick start

Import the component stylesheet **once** in your application's global CSS:

```css
@import "@tomny-dev/uzi/styles.css";
```

Then use components in your app:

```tsx
"use client";

import { Button, Card, ThemeProvider } from "@tomny-dev/uzi";

export function App() {
  return (
    <ThemeProvider defaultTheme="system" defaultAccent="blue">
      <Card padding="md">
        <h2>Welcome to Uzi</h2>
        <Button onClick={() => alert("Hello!")}>Get started</Button>
      </Card>
    </ThemeProvider>
  );
}
```

For installation variants and a longer walkthrough, see [Getting Started](docs/getting-started.md).

## What's included

| Area | Examples |
|---|---|
| UI primitives | `Button`, `Card`, `Surface`, `Input`, `Label`, `Checkbox`, `Select`, `MultiSelect`, `Modal`, `DropdownMenu` |
| App layout | `AppShell`, `SidebarNav`, `TopBar`, `PageContainer`, `PageHeader`, `SectionHeader`, `Stack`, `Inline` |
| Common patterns | `Toolbar`, `ToolbarGroup`, `EmptyState`, `Avatar`, `Pill`, `Stat`, `StatGroup` |
| Theming and feedback | `ThemeProvider`, `useTheme`, `ThemeToggleButton`, `ToastProvider`, `useToast`, [`useClipboard`](docs/getting-started.md#clipboard-feedback) |
| AI experiences | `AIChat`, `AIChatView`, `AIChatDock`, `FloatingActionStack`, `FloatingActionButton` |

These are representative exports, not an exhaustive API reference. Use the guides below for configuration and composition examples.

## Full-page layouts

Use `<AppShell documentLayout sidebar={navigation}>…</AppShell>` when the
shell owns the whole viewport. Import `@tomny-dev/uzi/styles.css`. The shell
and document share `--uzi-viewport-height` (100dvh with a 100vh fallback).
On browsers supporting `:has()`, the document stops scrolling only while
an opted-in shell is mounted. Keep footers inside the main pane. Omit the
prop for embedded shells and pages with surrounding document content.

For SpeedDial, pass the actual scroll pane as `scrollTarget`. Allow the last
item to scroll above the dial with padding inside that pane. Avoid reserving
a fixed footer or giving an ancestor its own 100vh minimum.

## Mobile quick actions

Use `SpeedDial` for a small set of related shortcuts on narrow screens. Keep
`FloatingActionStack` for direct access on larger screens. Render one at a time.
Pass a localized `label`, `closeLabel` and ordered `actions` with a stable
`id`, `label`, `icon`, `onSelect` and optional positive `count`. The final action
sits closest to the launcher. Set `badgeActionId` to mirror its count, and pass
`scrollTarget` (a scroll container ref) for temporary hiding on downward scroll.
The fixed launcher respects safe areas. Allow the last control in the page to
scroll above it. The dialog handles focus, Escape and outside dismissal.

## AI harness workspace

`packages/ai` is a private, server-only AI SDK 7 implementation workspace. Its public API is `@tomny-dev/uzi/ai`, shipped with the root Uzi package and release lifecycle. Standalone AI publishing is retired; existing registry releases remain available. See [AI integration](packages/ai/README.md).

## Cloudflare platform foundation

This repository also contains `packages/cloudflare`, a **private, Worker-only**
integration workspace for typed D1 bindings and standardized API errors. Its
public surface is the `@tomny-dev/uzi/cloudflare` subpath of the same published
Uzi package and version; it is independent of the UI bundle and never requires
the optional AI SDK peer. Do not import it in browser components. See
[Cloudflare integration](packages/cloudflare/README.md) and
[platform architecture](docs/architecture/cloudflare-platform.md).
The workspace itself is intentionally never published separately.

A runnable [Workers + D1 + Uzi example](examples/cloudflare-app/README.md) now
illustrates a real app API and migration. GitHub-hosted reusable
[quality](.github/workflows/cloudflare-quality.yml) and
[deployment](.github/workflows/cloudflare-deploy.yml) workflows live alongside
it; deployments must be invoked explicitly from a downstream repository.

## Documentation

- [Getting Started](docs/getting-started.md) — Installation, styles, and first components
- [Theming](docs/theming.md) — Light/dark mode, accent palettes, theme APIs, and CSS overrides
- [Layout Patterns](docs/guides/layout-patterns.md) — Dashboard and header compositions
- [Application Scaffolding](docs/guides/application-scaffolding.md) — Page structure, empty states, and stats
- [Visual Hierarchy](docs/guides/visual-hierarchy.md) — Surface, typography, border, and toolbar conventions
- [Form Patterns](docs/guides/form-patterns.md) — Input, Select, MultiSelect, and SegmentedToggle
- [Authentication](docs/guides/authentication.md) — Provider and email authentication UI boundaries
- [Transactional Email](docs/guides/transactional-email.md) — Optional server-only email delivery through an injected binding
- [AI Chat](docs/guides/ai-chat.md) — Streaming API contracts, scope authorization, and renderers
- [SSR and Next.js](docs/ssr.md) — Server rendering, stylesheet imports, and server-safe exports

## Using Uzi with coding agents

Installing the package does not automatically tell Claude Code, Codex, or other agents to prefer Uzi components. Add a rule to your consuming application's `AGENTS.md`, `CLAUDE.md`, or equivalent instructing agents to check Uzi before creating new shared UI primitives.

For component discovery, usage examples, and agent configuration, see the [Uzi MCP server guide](mcp/README.md). The MCP server is not bundled in the main npm package.

## SSR and Next.js

For SSR frameworks, keep the stylesheet import shown above to prevent a flash of unstyled components. The main package entry is a client entry; `@tomny-dev/uzi/server` exposes the server-safe `getThemeScript`, while `@tomny-dev/uzi/utils` exposes environment-neutral helpers such as `cx`.

See [SSR and Next.js](docs/ssr.md) for details.

## Contributing

Working on Uzi itself? See [CONTRIBUTING.md](CONTRIBUTING.md) for local development, Storybook, testing, and design conventions. Infrastructure maintainers can find the Cloudflare Pages setup in [Storybook Deployment](docs/deployment.md).
