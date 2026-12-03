import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Validate npm's candidate pack report before installing the actual tarball.
// This is a local compatibility check, not an authorization to publish.
export function checkCloudflarePack(manifest, packed, tarball) {
  assert.equal(manifest.name, "@tomny-dev/cloudflare");
  assert.match(manifest.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.equal(packed.name, manifest.name);
  assert.equal(packed.version, manifest.version);
  assert.equal(packed.filename, `tomny-dev-cloudflare-${manifest.version}.tgz`);
  assert.equal(packed.integrity, "sha512-" + createHash("sha512").update(tarball).digest("base64"));

  const files = packed.files.map(file => file.path);
  assert.equal(new Set(files).size, files.length, "Duplicate packed files");
  for (const required of ["package.json", "README.md", "dist/index.js", "dist/index.d.ts"]) {
    assert.ok(files.includes(required), `Missing packed file: ${required}`);
  }
  for (const path of files) {
    // Only the public manifest, docs and compiled runtime/declarations belong
    // in this small Worker package; reject source, tests and accidental secrets.
    const compiled = /^dist\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.d\.ts|\.js)$/.test(path);
    const document = /^(?:package\.json|README\.md|LICENSE(?:\.md|\.txt)?)$/.test(path);
    assert.ok(compiled || document, `Unexpected packed file: ${path}`);
  }
}
