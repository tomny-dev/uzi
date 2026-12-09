import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkCloudflarePack } from "./check-cloudflare-pack.mjs";

const manifest = JSON.parse(readFileSync(new URL("../packages/cloudflare/package.json", import.meta.url), "utf8"));
const version = process.env.RELEASE_VERSION;
assert.match(version ?? "", /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, "Use an exact stable version");
assert.equal(manifest.name, "@tomny-dev/cloudflare");
assert.equal(manifest.version, version, "Requested version must match the reviewed manifest");
assert.equal(manifest.private, false, "Package is still private; owner must authorize publication via reviewed manifest change");
assert.equal(manifest.repository.url, "git+https://github.com/tomny-dev/uzi.git");
if (process.argv[2]) {
  const dir = process.argv[2];
  const [packed] = JSON.parse(readFileSync(join(dir, "pack.json"), "utf8"));
  checkCloudflarePack(manifest, packed, readFileSync(join(dir, "tomny-dev-cloudflare-" + version + ".tgz")));
}
console.log("Cloudflare release checks passed");
