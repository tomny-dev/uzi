import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkPlatformPack } from "./check-platform-pack.mjs";

const registry = "--registry=https://registry.npmjs.org";
const exactVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseConsumerRelease(args) {
  if (!args.length) return null;
  if (args.length !== 2 || args[0] !== "--released" || !exactVersion.test(args[1])) {
    throw new Error("Usage: [--released <exact-uzi-version>]");
  }
  return args[1];
}

// Keep the same consumer assertions for the local candidate and the actual
// registry artifact. Never substitute a local build in released mode.
export function packConsumerArchive(root, directory, manifest, args) {
  const released = parseConsumerRelease(args);
  const version = released ?? manifest.version;
  const spec = "@tomny-dev/uzi@" + version;
  const [packed] = JSON.parse(execFileSync("npm", [
    "pack", "--ignore-scripts", "--json", "--pack-destination", directory,
    ...(released ? [registry, "--prefer-online", spec] : []),
  ], { cwd: root, encoding: "utf8" }));
  const archive = join(directory, "tomny-dev-uzi-" + version + ".tgz");
  checkPlatformPack({ ...manifest, version }, packed, readFileSync(archive));
  if (released) {
    const integrity = JSON.parse(execFileSync("npm", [
      "view", spec, "dist.integrity", "--json", registry, "--prefer-online",
    ], { cwd: root, encoding: "utf8" }));
    assert.equal(packed.integrity, integrity, "Downloaded tarball differs from registry integrity");
  }
  console.log("Verified " + (released ? "registry" : "candidate") + " Uzi " + version + " archive: " + packed.integrity);
  return packed;
}
