import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Validate npm's candidate pack report for the consolidated Uzi archive before
// installing the actual tarball. The published package must carry the UI entry
// points and both compiled platform modules (Cloudflare and AI). This is a
// local compatibility check, not an authorization to publish.
export function checkPlatformPack(manifest, packed, tarball) {
  assert.equal(manifest.name, "@tomny-dev/uzi");
  assert.match(manifest.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.equal(packed.name, manifest.name);
  assert.equal(packed.version, manifest.version);
  assert.equal(packed.filename, `tomny-dev-uzi-${manifest.version}.tgz`);
  assert.equal(packed.integrity, "sha512-" + createHash("sha512").update(tarball).digest("base64"));

  const files = packed.files.map(file => file.path);
  assert.equal(new Set(files).size, files.length, "Duplicate packed files");
  for (const required of [
    "package.json",
    "dist/index.js", "dist/index.d.ts",
    "dist/index.cjs",
    "dist/server.js", "dist/server.d.ts",
    "dist/utils.js", "dist/utils.d.ts",
    "dist/style.css",
    "dist/cloudflare/index.js", "dist/cloudflare/index.d.ts",
    "dist/ai/index.js", "dist/ai/index.d.ts",
    "dist/auth/index.js", "dist/auth/index.d.ts",
  ]) {
    assert.ok(files.includes(required), `Missing packed file: ${required}`);
  }
  for (const path of files) {
    // Only the public manifest, docs and compiled runtime/declarations/styles
    // belong in the published archive; reject source, tests, path traversal
    // and accidental secrets.
    const compiled = /^dist\/[A-Za-z0-9_./-]+\.(?:js|cjs|mjs|map|css|ts)$/.test(path) &&
      !path.split("/").includes("..") && !path.includes(".test.");
    const document = /^(?:package\.json|README\.md|LICENSE(?:\.md|\.txt)?)$/.test(path);
    assert.ok(compiled || document, `Unexpected packed file: ${path}`);
  }
}