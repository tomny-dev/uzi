import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const manifestAt = dir => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ui = manifestAt(root);
const example = manifestAt(join(root, "examples/cloudflare-app"));
const consumer = mkdtempSync(join(tmpdir(), "uzi-ui-only-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  const [packed] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", consumer], {
    cwd: root, encoding: "utf8",
  }));
  assert.equal(packed.name, ui.name);
  assert.equal(packed.version, ui.version);
  // Reuse the already maintained example's React/Vite compatibility versions,
  // but never install its Worker dependency, Wrangler, or workspace links.
  write("package.json", JSON.stringify({
    private: true,
    type: "module",
    packageManager: ui.packageManager,
    dependencies: {
      [ui.name]: "file:./" + packed.filename,
      react: example.dependencies.react,
      "react-dom": example.dependencies["react-dom"],
    },
    devDependencies: { vite: example.devDependencies.vite },
  }, null, 2) + "\n");
  run("pnpm", ["install", "--lockfile-only", "--ignore-scripts"]);
  const lock = readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  assert.doesNotMatch(lock, /@tomny-dev\/(?:cloudflare|ai)(?:['":@/]|$)/m);
  run("pnpm", ["install", "--frozen-lockfile"]);
  assert.equal(readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8"), lock);
  const installed = realpathSync(join(consumer, "node_modules", ui.name));
  const installedRelative = relative(consumer, installed);
  assert.ok(installedRelative && installedRelative !== ".." && !installedRelative.startsWith(".." + sep));
  assert.equal(manifestAt(installed).version, ui.version);

  write("server.mjs", `
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@tomny-dev/uzi";
import { getThemeScript } from "@tomny-dev/uzi/server";
import { cx } from "@tomny-dev/uzi/utils";

const require = createRequire(import.meta.url);
for (const name of ["@tomny-dev/cloudflare", "@tomny-dev/ai", "wrangler"]) {
  assert.throws(() => require.resolve(name), { code: "MODULE_NOT_FOUND" });
}
assert.equal(typeof globalThis.document, "undefined");
assert.ok(renderToStaticMarkup(createElement(Button, null, "UI-only fixture")).includes(">UI-only fixture</button>"));
assert.match(getThemeScript(), /data-uzi-theme/);
assert.equal(cx("server", false, "safe"), "server safe");
assert.match(require("@tomny-dev/uzi/server").getThemeScript(), /data-uzi-theme/);
assert.equal(require("@tomny-dev/uzi/utils").cx("server", false, "safe"), "server safe");
console.log("Packed UI-only Node SSR and ESM/CommonJS server exports passed.");
`);
  run(process.execPath, ["server.mjs"]);

  write("index.html", '<!doctype html><html><body><div id="root"></div><script type="module" src="/browser.mjs"></script></body></html>');
  write("browser.mjs", `
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@tomny-dev/uzi";
import "@tomny-dev/uzi/styles.css";
createRoot(document.getElementById("root")).render(createElement(Button, null, "UI-only fixture"));
`);
  run("pnpm", ["exec", "vite", "build"]);
  assert.match(readFileSync(join(consumer, "dist", "index.html"), "utf8"), /assets\//);
  console.log("Packed UI-only browser bundle passed without optional platform packages.");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
