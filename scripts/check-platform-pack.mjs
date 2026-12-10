import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Entry points every Uzi archive carries. Platform modules are not hardcoded:
// they are derived from the manifest's declared export set, so a candidate pack
// is held to the modules it declares (for example ./auth) while a frozen
// published archive is only held to what that release actually shipped.
const CORE_REQUIRED = [
  "package.json",
  "dist/index.js", "dist/index.d.ts",
  "dist/index.cjs",
  "dist/server.js", "dist/server.d.ts",
  "dist/utils.js", "dist/utils.d.ts",
  "dist/style.css",
];

const PLATFORM_INDEX = /^\.\/dist\/([A-Za-z0-9_.-]+)\/index\.(?:js|d\.ts)$/;

function declaredPlatformModules(manifest) {
  const modules = new Set();
  const walk = (value) => {
    if (typeof value === "string") {
      const match = PLATFORM_INDEX.exec(value);
      if (match) modules.add(match[1]);
      return;
    }
    if (value !== null && typeof value === "object") {
      for (const nested of Object.values(value)) walk(nested);
    }
  };
  for (const target of Object.values(manifest.exports ?? {})) walk(target);
  return [...modules].sort();
}

// Validate npm's candidate pack report for the consolidated Uzi archive before
// installing the actual tarball. The published package must carry the UI entry
// points and every compiled platform module its manifest declares. This is a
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
  const required = [...CORE_REQUIRED];
  for (const module of declaredPlatformModules(manifest)) {
    required.push(`dist/${module}/index.js`, `dist/${module}/index.d.ts`);
  }
  for (const file of required) {
    assert.ok(files.includes(file), `Missing packed file: ${file}`);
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