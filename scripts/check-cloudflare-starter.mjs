import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { checkCloudflarePack } from "./check-cloudflare-pack.mjs";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./export-cloudflare-starter.mjs", import.meta.url));
const example = fileURLToPath(new URL("../examples/cloudflare-app/", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

test("exports only standalone source with explicit versions and local D1 tooling", () => {
  const temp = mkdtempSync(join(tmpdir(), "uzi-starter-test-"));
  try {
    const target = join(temp, "app");
    const result = run(target, "1.2.3", "0.4.5");
    assert.equal(result.status, 0, result.stderr);
    const manifest = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
    assert.equal(manifest.dependencies["@tomny-dev/uzi"], "1.2.3");
    assert.equal(manifest.dependencies["@tomny-dev/cloudflare"], "0.4.5");
    assert.match(manifest.devDependencies.wrangler, /^\d+\.\d+\.\d+$/);
    assert.match(manifest.packageManager, /^pnpm@\d+\.\d+\.\d+$/);
    assert.doesNotMatch(JSON.stringify(manifest), /workspace:|--remote|pnpm dlx/);
    assert.match(manifest.scripts.dev, /--local.*127\.0\.0\.1/);
    assert.match(manifest.scripts["db:local"], /--local/);
    assert.equal(manifest.scripts.deploy, undefined);
    const config = JSON.parse(readFileSync(join(target, "wrangler.local.jsonc"), "utf8"));
    assert.equal(config.d1_databases[0].database_id, "00000000-0000-4000-8000-000000000000");
    for (const file of ["src/main.tsx", "worker/index.ts", "migrations/0001_items.sql", "tests/worker.node.mjs", "README.md"]) {
      assert.deepEqual(readFileSync(join(target, file)), readFileSync(join(example, file === "README.md" ? "STARTER.md" : file)), file);
    }
    for (const file of ["node_modules", "dist", ".env", "wrangler.jsonc", "pnpm-workspace.yaml", "pnpm-lock.yaml"]) {
      assert.ok(!existsSync(join(target, file)), file);
    }
    writeFileSync(join(target, "sentinel"), "preserve");
    assert.notEqual(run(target, "1.2.3", "0.4.5").status, 0);
    assert.equal(readFileSync(join(target, "sentinel"), "utf8"), "preserve");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("rejects missing, mutable and workspace versions before creating output", () => {
  const temp = mkdtempSync(join(tmpdir(), "uzi-starter-test-"));
  try {
    const target = join(temp, "app");
    for (const version of ["latest", "^1.2.3", "workspace:*", "file:../uzi", "01.2.3", "1.2.3-beta.1", ""]) {
      assert.notEqual(run(target, version, "0.4.5").status, 0, version);
      assert.notEqual(run(target, "1.2.3", version).status, 0, version);
      assert.ok(!existsSync(target));
    }
    assert.notEqual(run(target, "1.2.3").status, 0);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});


test("released consumer verification rejects non-exact pins and unknown options before install", () => {
  const verifier = fileURLToPath(new URL("./verify-cloudflare-starter-consumer.mjs", import.meta.url));
  for (const args of [
    ["--released"], ["--released", "1.2.3"], ["--released", "latest", "0.4.5"],
    ["--released", "1.2.3", "file:../cloudflare"], ["--released", "1.2.3", "^0.4.5"],
    ["--released", "1.2.3", "0.4.5", "--extra"], ["--unknown"],
  ]) {
    const result = spawnSync(process.execPath, [verifier, ...args], { encoding: "utf8", timeout: 5000 });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Usage: node scripts\/verify-cloudflare-starter-consumer\.mjs/);
  }
});

test("Cloudflare candidate pack verifies manifest, integrity and public file boundary", () => {
  const manifest = { name: "@tomny-dev/cloudflare", version: "0.1.0", private: true };
  const tarball = Buffer.from("synthetic archive fixture");
  const packed = {
    name: manifest.name, version: manifest.version, filename: "tomny-dev-cloudflare-0.1.0.tgz",
    integrity: "sha512-" + createHash("sha512").update(tarball).digest("base64"),
    files: ["package.json", "README.md", "dist/index.js", "dist/index.d.ts", "dist/errors.js", "dist/errors.d.ts"].map(path => ({ path })),
  };
  assert.doesNotThrow(() => checkCloudflarePack(manifest, packed, tarball));
  assert.throws(() => checkCloudflarePack(manifest, { ...packed, version: "0.2.0" }, tarball));
  assert.throws(() => checkCloudflarePack(manifest, { ...packed, filename: "../outside.tgz" }, tarball));
  assert.throws(() => checkCloudflarePack(manifest, packed, Buffer.from("different archive")));
  for (const path of [".env", "src/index.ts", "dist/.env", "dist/index.test.js", "dist/../secret.js"]) {
    assert.throws(() => checkCloudflarePack(manifest, { ...packed, files: [...packed.files, { path }] }, tarball));
  }
  assert.throws(() => checkCloudflarePack(manifest, { ...packed, files: packed.files.slice(0, 3) }, tarball));
  assert.throws(() => checkCloudflarePack(manifest, { ...packed, files: [...packed.files, packed.files[0]] }, tarball));
});
