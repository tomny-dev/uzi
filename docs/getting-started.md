# Getting Started

## Installation

```bash
pnpm add @tomny-dev/uzi
```

## Importing Styles

Import the bundled component styles once at the entry point of your application:

```css
@import "@tomny-dev/uzi/styles.css";
```

If you are using Vite or a bundler that supports CSS imports in JavaScript, you can also import it from JS:

```ts
import "@tomny-dev/uzi/styles.css";
```

## Minimal Example (Button + Card + ThemeProvider)

Wrap your app in `ThemeProvider` and render any component:

```tsx
"use client";

import { Button, Card, ThemeProvider } from "@tomny-dev/uzi";

export function App() {
  return (
    <ThemeProvider defaultTheme="system" defaultAccent="blue">
      <Card padding="md">
        <h2>Welcome to uzi</h2>
        <Button onClick={() => alert("Hello!")}>Click me</Button>
      </Card>
    </ThemeProvider>
  );
}
```

## The cx() Utility

`cx` is a lightweight utility that concatenates truthy string arguments with spaces. It is used by every uzi component for class merging so consumers can pass custom `className` props without conflicts.

```ts
import { cx } from "@tomny-dev/uzi/utils";

cx("base-class", false, null, "conditional-class"); // "base-class conditional-class"
```

The `@tomny-dev/uzi/utils` entry is environment-neutral, so `cx` can be called from
Next.js Server Components as well as Client Components. The root package continues to
export `cx` for compatibility with existing client-side imports.

It is **not** `clsx` or `tailwind-merge` — it simply filters out falsy values and joins the rest with spaces. This means later arguments always win in case of duplicate class names.

## Accent Palette Reference

uzi ships with six accent palettes:

- `blue`
- `cyan`
- `violet`
- `emerald`
- `amber`
- `rose`

The default accent is `blue`. Change it via `ThemeProvider`'s `defaultAccent` prop or programmatically through `useTheme`'s `setAccent`:

```tsx
import { ThemeProvider, useTheme } from "@tomny-dev/uzi";

function AccentPicker() {
  const { accent, setAccent } = useTheme();
  return (
    <button onClick={() => setAccent("violet")}>Switch to violet</button>
  );
}
```

See [Theming](./theming.md) for the full API.

## Clipboard feedback

Call `copy` from a user gesture. Keep the original text selectable if the browser
blocks clipboard access. Announce the result without repeating the copied value.

```tsx
"use client";

import { useClipboard } from "@tomny-dev/uzi";

function CopyAddress({ address }: { address: string }) {
  const { copy, status } = useClipboard(address);
  return (
    <div>
      <input aria-label="Server address" readOnly value={address} />
      <button type="button" onClick={copy} disabled={status === "pending"}>
        Copy address
      </button>
      <span role="status">
        {status === "copied" && "Copied"}
        {status === "failed" && "Select the address and copy it manually."}
      </span>
    </div>
  );
}
```

`useClipboard(value, resetAfterMs = 2000)` starts idle. Success resets after the
delay. Failure persists until retry or a value change. Changing the value clears
feedback and ignores any outstanding result.
