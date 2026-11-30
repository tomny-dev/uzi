import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const cloudflare = join(root, "packages/cloudflare");
const temp = mkdtempSync(join(tmpdir(), "uzi-standalone-consumer-"));
const app = join(temp, "app");
const manifestAt = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: "inherit" });

try {
  const ui = manifestAt(root);
  const worker = manifestAt(cloudflare);
  // Exercise the public exporter exactly as a consumer would, then substitute
  // only the two unreleased package pins with locally built candidate tarballs.
  run(process.execPath, [join(root, "scripts/export-cloudflare-starter.mjs"), app, ui.version, worker.version], root);
  const tarballs = join(app, "candidate-packages");
  mkdirSync(tarballs);
  const manifest = manifestAt(app);
  for (const [dir, pkg] of [[root, ui], [cloudflare, worker]]) {
    const [packed] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", tarballs], {
      cwd: dir, encoding: "utf8",
    }));
    assert.equal(packed.name, pkg.name);
    assert.equal(packed.version, pkg.version);
    assert.equal(manifest.dependencies[pkg.name], pkg.version);
    manifest.dependencies[pkg.name] = "file:./candidate-packages/" + packed.filename;
  }
  writeFileSync(join(app, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
  run("pnpm", ["install", "--lockfile-only", "--ignore-scripts"], app);
  const lock = readFileSync(join(app, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  run("pnpm", ["install", "--frozen-lockfile"], app);
  assert.equal(readFileSync(join(app, "pnpm-lock.yaml"), "utf8"), lock);
  for (const pkg of [ui, worker]) {
    const installed = realpathSync(join(app, "node_modules", pkg.name));
    const relativePath = relative(app, installed);
    assert.ok(relativePath && relativePath !== ".." && !relativePath.startsWith(".." + sep), "Candidate resolved outside standalone consumer");
    assert.equal(manifestAt(installed).version, pkg.version);
  }
  run("pnpm", ["typecheck"], app);
  run("pnpm", ["test"], app);
  run("pnpm", ["build"], app);
  // The exported config uses a synthetic local database ID. No remote action.
  run("pnpm", ["db:local"], app);
  console.log("Standalone exported source passed frozen candidate-tarball install, typecheck, tests, build and local migration.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
