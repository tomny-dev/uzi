import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const manifestAt = dir => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ui = manifestAt(root);
const consumer = mkdtempSync(join(tmpdir(), "uzi-ai-consumer-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  // Verify the real packed archive, not the workspace dist, so the published
  // AI subpath and its optional AI SDK peer behave exactly as released.
  const [packed] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", consumer], {
    cwd: root, encoding: "utf8",
  }));
  assert.equal(packed.name, ui.name);
  assert.equal(packed.version, ui.version);
  const packedFiles = packed.files.map(file => file.path);
  for (const moduleEntry of ["dist/ai/index.js", "dist/ai/index.d.ts"]) {
    assert.ok(packedFiles.includes(moduleEntry), `Missing packed file: ${moduleEntry}`);
  }
  // Reuse the repository's own AI SDK and TypeScript versions as a real
  // consumer would install them; no workspace links are involved.
  const example = manifestAt(join(root, "examples/cloudflare-app"));
  write("package.json", JSON.stringify({
    private: true,
    type: "module",
    packageManager: ui.packageManager,
    dependencies: {
      [ui.name]: "file:./" + packed.filename,
      ai: ui.devDependencies.ai,
      react: example.dependencies.react,
      "react-dom": example.dependencies["react-dom"],
    },
    devDependencies: {
      "@types/react": ui.devDependencies["@types/react"],
      "@types/react-dom": ui.devDependencies["@types/react-dom"],
      typescript: ui.devDependencies.typescript,
    },
  }, null, 2) + "\n");
  run("pnpm", ["install", "--lockfile-only", "--ignore-scripts"]);
  const lock = readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  run("pnpm", ["install", "--frozen-lockfile"]);
  assert.equal(readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8"), lock);
  const installed = realpathSync(join(consumer, "node_modules", ui.name));
  const installedRelative = relative(consumer, installed);
  assert.ok(installedRelative && installedRelative !== ".." && !installedRelative.startsWith(".." + sep));
  assert.equal(manifestAt(installed).version, ui.version);

  const tsc = createRequire(join(root, "package.json")).resolve("typescript/lib/tsc.js");
  const fixture = join(consumer, "consumer.mts");
  write("consumer.mts", `
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@tomny-dev/uzi";
import {
  createEvidenceRegistry, createHarnessAgent, createLiteLLMMcpSearch,
  createSearxngSearch, createWebSearchTool, isSafeInternalPath, isSafePublicWebURL,
  type EvidenceSource, type HarnessAgentOptions,
} from "@tomny-dev/uzi/ai";
import { apiError, requireD1, type D1DatabaseLike, type D1PreparedStatementLike } from "@tomny-dev/uzi/cloudflare";

// The UI layer keeps working beside the server-only AI module.
if (!renderToStaticMarkup(createElement(Button, null, "AI consumer")).includes(">AI consumer</button>")) {
  throw new Error("UI render failed beside the AI module");
}

const model = { provider: "test", modelId: "fake" } as HarnessAgentOptions["model"];
const agent = createHarnessAgent({ model, instructions: "test", maxSteps: 1 });
if (typeof agent.generate !== "function" || typeof agent.stream !== "function") throw new Error("Agent harness did not build");

const citations = createEvidenceRegistry();
if (citations.addVerified({ path: "/guides/intro", title: "Intro" }) !== true) throw new Error("Valid source rejected");
if (citations.addVerified({ path: "//evil.example", title: "Bad" }) !== false) throw new Error("Unsafe path accepted");
if (citations.addVerified({ path: "/blank", title: "   " }) !== false) throw new Error("Blank title accepted");
const selected: readonly EvidenceSource[] = citations.select(["/guides/intro", "/invented"]);
if (selected.length !== 1 || selected[0].path !== "/guides/intro") throw new Error("Evidence selection regressed");

if (typeof createSearxngSearch({ baseURL: "https://search.example" }) !== "function") throw new Error("Searxng adapter missing");
if (typeof createLiteLLMMcpSearch({ baseURL: "https://gateway.example", apiKey: "k" }) !== "function") throw new Error("LiteLLM adapter missing");
if (typeof createWebSearchTool({ search: async () => [] }) !== "object") throw new Error("Web search tool missing");
if (!isSafeInternalPath("/docs/uzi") || !isSafePublicWebURL("https://example.com")) throw new Error("Safety helpers regressed");

// Cloudflare helpers remain usable from the same consolidated archive.
const statement: D1PreparedStatementLike = { bind: () => statement, first: async () => null, all: async () => ({ results: [], success: true }), run: async () => undefined };
const db: D1DatabaseLike = { prepare: () => statement };
if (requireD1({ DB: db }, "DB") !== db) throw new Error("D1 binding mismatch");
if (apiError(404, "NOT_FOUND", "missing").status !== 404) throw new Error("API error contract regressed");
console.log("Packed AI consumer passed: UI, AI harness, evidence registry and Cloudflare helpers from one archive.");
`);
  execFileSync(process.execPath, [tsc, "--noEmit", "--strict", "--skipLibCheck", "--target", "ES2022", "--lib", "ES2022,DOM", "--module", "NodeNext", "--moduleResolution", "NodeNext", fixture], {
    cwd: consumer,
    stdio: "inherit",
  });
  execFileSync(process.execPath, ["--experimental-strip-types", fixture], { cwd: consumer, stdio: "inherit" });
} finally {
  rmSync(consumer, { recursive: true, force: true });
}