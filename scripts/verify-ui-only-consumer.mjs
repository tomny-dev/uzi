import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { assistantUiPins } from "./assistant-ui-pins.mjs";
import { packConsumerArchive } from "./pack-consumer-archive.mjs";
import { runPnpmInstall } from "./run-pnpm-install.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const manifestAt = dir => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ui = manifestAt(root);
const example = manifestAt(join(root, "examples/cloudflare-app"));
const consumer = mkdtempSync(join(tmpdir(), "uzi-ui-only-"));
const bare = mkdtempSync(join(tmpdir(), "uzi-ui-only-bare-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  const packed = packConsumerArchive(root, consumer, ui, process.argv.slice(2));

  // The request utilities first shipped in 0.22.0. Keep the existing
  // consolidated 0.21.x acceptance path working, but require the exports
  // for every newer archive rather than silently skipping missing exports.
  const [major, minor] = packed.version.split(".").map(Number);
  const hasRequestUtilities = major > 0 || minor >= 22;

  // Phase 1: the archive alone, with no dependencies installed at all. This
  // proves the optional-peer contract directly: the Cloudflare subpath is
  // self-contained and works without the AI SDK, while each other entry point
  // fails only on its own missing peer instead of breaking the package.
  execFileSync("tar", ["-xzf", join(consumer, packed.filename), "-C", bare]);
  mkdirSync(join(bare, "node_modules", "@tomny-dev"), { recursive: true });
  renameSync(join(bare, "package"), join(bare, "node_modules", "@tomny-dev", "uzi"));
  const bareManifest = manifestAt(join(bare, "node_modules", "@tomny-dev", "uzi"));
  assert.equal(bareManifest.peerDependencies.ai, ui.peerDependencies.ai);
  assert.equal(bareManifest.peerDependenciesMeta.ai.optional, true);
  assert.equal(bareManifest.dependencies.ai, undefined);
  writeFileSync(join(bare, "check.mjs"), `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiError, requireD1, MissingBindingError } from "@tomny-dev/uzi/cloudflare";

// Worker/D1 helpers need no dependencies: they work with nothing else
// installed, in particular without the AI SDK.
const db = { prepare: () => ({ all: async () => ({ results: [], success: true }) }) };
assert.equal(requireD1({ DB: db }, "DB"), db);
assert.throws(() => requireD1({}, "DB"), MissingBindingError);
assert.equal(apiError(503, "DATABASE_UNAVAILABLE", "down").status, 503);
// Check real exported behavior in the dependency-free archive, not workspace source.
if (${hasRequestUtilities}) {
  const { readBoundedJson, isSameOrigin } = await import("@tomny-dev/uzi/cloudflare");
  const url = "https://example.test/api";
  const post = (body, headers = {}) => new Request(url, { method: "POST", body, headers });
  assert.deepEqual(await readBoundedJson(post('"é"'), { maxBytes: 4 }), { ok: true, value: "é" });
  assert.deepEqual(await readBoundedJson(post('"é"', { "content-length": "1" }), { maxBytes: 3 }), { ok: false, reason: "payload_too_large" });
  assert.deepEqual(await readBoundedJson(post(new Uint8Array([34, 255, 34])), { maxBytes: 4 }), { ok: false, reason: "invalid_json" });
  assert.equal(isSameOrigin(post("{}", { origin: "https://example.test", "sec-fetch-site": "same-origin" })), true);
  assert.equal(isSameOrigin(post("{}", { origin: "https://example.test", "sec-fetch-site": "cross-site" })), false);
  assert.equal(isSameOrigin(post("{}", { origin: "https://other.test" })), false);
  assert.equal(isSameOrigin(post("{}")), false);
  assert.equal(isSameOrigin(post("{}"), { allowMissingOrigin: true }), true);
  console.log("Bare archive request utilities passed: byte limits, UTF-8 and origin policy.");
} else {
  console.log("Request utilities not required before Uzi 0.22.0.");
}
// The UI entry requires only its React peers; the AI entry requires only the
// optional AI SDK peer. Neither failure may affect the other subpaths.
await assert.rejects(() => import("@tomny-dev/uzi"), error => {
  assert.match(error.message ?? "", /['"]react(?:-dom)?['"]/);
  return true;
});
await assert.rejects(() => import("@tomny-dev/uzi/ai"), error => {
  assert.match(error.message ?? "", /['"]ai['"]/);
  return true;
});
// The auth subpath is checked only when the archive's manifest declares it:
// candidate packs prove the injected-factory contract end to end, while frozen
// published releases are held to what they actually shipped.
const barePkg = JSON.parse(readFileSync(new URL("./node_modules/@tomny-dev/uzi/package.json", import.meta.url), "utf8"));
if (Object.hasOwn(barePkg.exports ?? {}, "./auth")) {
  const authModule = await import("@tomny-dev/uzi/auth");
  for (const name of ["createAuth", "buildUziAuthOptions", "getSession", "requireSession"]) {
    if (typeof authModule[name] !== "function") throw new Error("Missing auth export: " + name);
  }
  let originRejection = null;
  try {
    authModule.createAuth({
      betterAuth: () => ({}),
      database: {},
      secret: "bare-archive-check-secret-value",
      baseURL: "http://app.example.com",
    });
  } catch (error) {
    originRejection = error;
  }
  if (!(originRejection && originRejection.name === "UziAuthConfigError")) {
    throw new Error("createAuth must enforce exact https origins without Better Auth installed");
  }
}
// The email subpath has the same no-dependency contract: it loads and
// validates with nothing installed, no provider SDK and no Better Auth.
if (Object.hasOwn(barePkg.exports ?? {}, "./email")) {
  const emailModule = await import("@tomny-dev/uzi/email");
  for (const name of ["createEmailTransport", "buildVerificationEmail", "buildPasswordResetEmail", "createAuthEmailCallbacks"]) {
    if (typeof emailModule[name] !== "function") throw new Error("Missing email export: " + name);
  }
  let bindingRejection = null;
  try {
    emailModule.createEmailTransport({ binding: undefined, bindingName: "EMAIL", from: "noreply@example.com" });
  } catch (error) {
    bindingRejection = error;
  }
  if (!(bindingRejection && bindingRejection.name === "UziEmailConfigError")) {
    throw new Error("createEmailTransport must fail closed on a missing binding with nothing installed");
  }
}
console.log("Bare packed archive passed: Cloudflare works with no dependencies; UI and AI fail only on their own missing peers; the auth and email subpaths are proven when the manifest declares them.");
`);
  execFileSync(process.execPath, ["check.mjs"], { cwd: bare, stdio: "inherit" });

  // Phase 2: a real UI-only consumer. Reuse the already maintained example's
  // React/Vite compatibility versions, but never install its Worker
  // dependency, Wrangler, or workspace links.
  write("package.json", JSON.stringify({
    private: true,
    type: "module",
    packageManager: ui.packageManager,
    pnpm: { overrides: { ...assistantUiPins } },
    dependencies: {
      [ui.name]: "file:./" + packed.filename,
      react: example.dependencies.react,
      "react-dom": example.dependencies["react-dom"],
    },
    devDependencies: { vite: example.devDependencies.vite },
  }, null, 2) + "\n");
  await runPnpmInstall(["install", "--lockfile-only", "--ignore-scripts"], consumer);
  const lock = readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  assert.doesNotMatch(lock, /@tomny-dev\/(?:cloudflare|ai|auth)(?:['":@/]|$)/m);
  assert.doesNotMatch(lock, /better-auth/);
  await runPnpmInstall(["install", "--frozen-lockfile"], consumer);
  assert.equal(readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8"), lock);
  const installed = realpathSync(join(consumer, "node_modules", ui.name));
  const installedRelative = relative(consumer, installed);
  assert.ok(installedRelative && installedRelative !== ".." && !installedRelative.startsWith(".." + sep));
  const installedManifest = manifestAt(installed);
  assert.equal(installedManifest.version, packed.version);
  assert.equal(installedManifest.peerDependenciesMeta.ai.optional, true);

  write("server.mjs", `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@tomny-dev/uzi";
import { getThemeScript } from "@tomny-dev/uzi/server";
import { cx } from "@tomny-dev/uzi/utils";
import { apiError, requireD1, MissingBindingError } from "@tomny-dev/uzi/cloudflare";

const require = createRequire(import.meta.url);
// Legacy separately published packages and Wrangler are not dependencies of
// the consolidated archive; only the Uzi subpaths ship platform code.
for (const name of ["@tomny-dev/cloudflare", "@tomny-dev/ai", "@tomny-dev/auth", "wrangler"]) {
  assert.throws(() => require.resolve(name), { code: "MODULE_NOT_FOUND" });
}
assert.equal(typeof globalThis.document, "undefined");
assert.ok(renderToStaticMarkup(createElement(Button, null, "UI-only fixture")).includes(">UI-only fixture</button>"));
assert.match(getThemeScript(), /data-uzi-theme/);
assert.equal(cx("server", false, "safe"), "server safe");
assert.match(require("@tomny-dev/uzi/server").getThemeScript(), /data-uzi-theme/);
assert.equal(require("@tomny-dev/uzi/utils").cx("server", false, "safe"), "server safe");
// The auth module is part of the same archive and loads for UI-only
// consumers without Better Auth installed, but only when the installed
// manifest declares the subpath; published releases are held to their own
// export set.
const installedPkg = JSON.parse(readFileSync("./node_modules/@tomny-dev/uzi/package.json", "utf8"));
if (Object.hasOwn(installedPkg.exports ?? {}, "./auth")) {
  const authModule = await import("@tomny-dev/uzi/auth");
  for (const name of ["createAuth", "buildUziAuthOptions", "getSession", "requireSession"]) {
    if (typeof authModule[name] !== "function") throw new Error("Missing auth export: " + name);
  }
}
assert.throws(() => require.resolve("better-auth"), { code: "MODULE_NOT_FOUND" });
// The Cloudflare module is part of the same archive and works for Worker
// consumers in a UI-only install.
const db = { prepare: () => ({ all: async () => ({ results: [], success: true }) }) };
assert.equal(requireD1({ DB: db }, "DB"), db);
assert.throws(() => requireD1({}, "DB"), MissingBindingError);
const errorResponse = apiError(503, "DATABASE_UNAVAILABLE", "Database unavailable");
assert.equal(errorResponse.status, 503);
console.log("Packed UI-only Node SSR, ESM/CommonJS server and Cloudflare exports passed.");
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
  // Browser bundle boundary: no server-only platform code may leak into the
  // UI bundle even though the same archive ships those modules.
  for (const asset of readdirSync(join(consumer, "dist", "assets"))) {
    const source = readFileSync(join(consumer, "dist", "assets", asset), "utf8");
    assert.doesNotMatch(source, /Missing or invalid D1 binding|createEvidenceRegistry|createHarnessAgent|createAuth|UziAuthConfigError/, `Platform code leaked into browser asset ${asset}`);
  }
  console.log("Packed UI-only browser bundle passed without optional platform packages or server-only code.");
} finally {
  rmSync(consumer, { recursive: true, force: true });
  rmSync(bare, { recursive: true, force: true });
}