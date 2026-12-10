import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assistantUiPins } from "./assistant-ui-pins.mjs";
import { checkPlatformPack } from "./check-platform-pack.mjs";

// Install the built consolidated tarball outside the workspace, rather than
// importing dist directly. Run `pnpm build` first so dist/ carries both
// platform modules.
const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(join(packageDirectory, "package.json"));
const tsc = require.resolve("typescript/lib/tsc.js");
const args = process.argv.slice(2);
const stageWorker = args.length === 1 && args[0] === "--stage-worker";
if (args.length && !stageWorker) throw new Error("Usage: test-cloudflare-package.mjs [--stage-worker]");
if (stageWorker && (!process.env.RUNNER_TEMP || !process.env.GITHUB_OUTPUT)) {
  throw new Error("--stage-worker requires a GitHub Actions temporary directory and output file");
}
const consumer = mkdtempSync(join(stageWorker ? process.env.RUNNER_TEMP : tmpdir(), "uzi-cloudflare-package-"));
let retained = false;

try {
  const [packed] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", consumer], {
    cwd: packageDirectory,
    encoding: "utf8",
  }));
  const manifest = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8"));
  // Resolve only the expected package archive, never an arbitrary report path.
  const archive = join(consumer, `tomny-dev-uzi-${manifest.version}.tgz`);
  checkPlatformPack(manifest, packed, readFileSync(archive));
  console.log("Consolidated Uzi candidate tarball contents and SHA-512 integrity verified.");
  writeFileSync(join(consumer, "package.json"), JSON.stringify({ private: true, type: "module", overrides: { ...assistantUiPins } }));
  execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false", archive], {
    cwd: consumer,
    stdio: "inherit",
  });

  const fixture = join(consumer, "consumer.mts");
  writeFileSync(fixture, `
import { apiError, requireD1, MissingBindingError, type ApiErrorBody, type D1DatabaseLike } from "@tomny-dev/uzi/cloudflare";

const db: D1DatabaseLike = { prepare() { throw new Error("not called"); } };
if (requireD1({ DB: db }, "DB") !== db) throw new Error("D1 binding mismatch");
try {
  requireD1({ DB: null }, "DB");
  throw new Error("Expected invalid binding to throw");
} catch (error) {
  if (!(error instanceof MissingBindingError)) throw error;
}
const response = apiError(404, "NOT_FOUND", "Item not found");
const body: ApiErrorBody = await response.json();
if (response.status !== 404 || response.headers.get("cache-control") !== "no-store" || body.error.code !== "NOT_FOUND" || body.error.message !== "Item not found") {
  throw new Error("Unexpected API error response");
}
`);
  execFileSync(process.execPath, [tsc, "--noEmit", "--strict", "--target", "ES2022", "--lib", "ES2022,DOM", "--module", "NodeNext", "--moduleResolution", "NodeNext", fixture], {
    cwd: consumer,
    stdio: "inherit",
  });
  execFileSync(process.execPath, ["--experimental-strip-types", fixture], { cwd: consumer, stdio: "inherit" });
  console.log("Packed Cloudflare Worker consumer passed type and runtime checks against the consolidated archive.");
  if (stageWorker) {
    // Copy only the already-built example's runtime inputs. In particular, do not
    // copy its workspace package.json or node_modules: Wrangler must bundle the
    // tarball installed above, not a workspace link or source file.
    const example = fileURLToPath(new URL("../examples/cloudflare-app/", import.meta.url));
    for (const entry of ["worker", "dist", "migrations", "wrangler.jsonc"]) {
      cpSync(join(example, entry), join(consumer, entry), { recursive: true });
    }
    appendFileSync(process.env.GITHUB_OUTPUT, `directory=${consumer}\n`);
    retained = true;
  }
} finally {
  if (!retained) rmSync(consumer, { recursive: true, force: true });
}