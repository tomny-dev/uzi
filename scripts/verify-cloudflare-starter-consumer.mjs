import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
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

async function verifyWorkerRuntime() {
  // CI runs on Linux. The entire pnpm/Wrangler process group belongs to this
  // disposable consumer and must be stopped before its directory is removed.
  if (process.platform !== "linux") throw new Error("Standalone runtime verification requires Linux");
  // Do not accidentally smoke-test an already running local application.
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(8787, "127.0.0.1", () => probe.close(error => error ? reject(error) : resolve()));
  });
  const worker = spawn("pnpm", ["exec", "wrangler", "dev", "--local", "--ip", "127.0.0.1", "--port", "8787", "--config", "wrangler.local.jsonc"], {
    cwd: app,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: "inherit",
    detached: true,
  });
  let spawnError;
  worker.once("error", error => { spawnError = error; });
  const closed = new Promise(resolve => worker.once("close", resolve));
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (spawnError) throw spawnError;
      if (worker.exitCode !== null || worker.signalCode !== null) throw new Error("Standalone Worker exited before becoming ready");
      let ready = false;
      try {
        const response = await fetch("http://127.0.0.1:8787/api/health", { redirect: "error", signal: AbortSignal.timeout(2000) });
        ready = response.ok;
        await response.body?.cancel();
      } catch {
        // Wrangler may still be starting. Poll only within the bounded window.
      }
      if (ready) {
        run(process.execPath, [join(root, "scripts/smoke-cloudflare-demo.mjs"), "--local"], app);
        return;
      }
      await delay(2000);
    }
    throw new Error("Standalone Worker did not become ready");
  } finally {
    if (worker.pid) {
      try { process.kill(-worker.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
      await Promise.race([closed, delay(5000)]);
      // A child may outlive its pnpm parent; terminate only our process group.
      try { process.kill(-worker.pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; }
      await closed;
    }
  }
}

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
  await verifyWorkerRuntime();
  console.log("Standalone exported source passed frozen candidate-tarball install, typecheck, tests, build, local migration and actual Worker smoke tests.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
