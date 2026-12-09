import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConsumerRelease } from "./pack-consumer-archive.mjs";
import { assertStandaloneLockfile } from "./consumer-lockfile.mjs";

test("candidate mode is explicit default; released mode requires a stable exact pin", () => {
  assert.equal(parseConsumerRelease([]), null);
  assert.equal(parseConsumerRelease(["--released", "0.21.0"]), "0.21.0");
  assert.equal(parseConsumerRelease(["--released", "12.3.45"]), "12.3.45");
});

test("reject tags, ranges, previews, malformed versions and extra arguments", () => {
  for (const version of ["latest", "pr-153", "^0.21.0", "0.21.x", "0.21.0-beta.1", "01.2.3", "", "0.21.0+build", "0.21.0\n"]) {
    assert.throws(() => parseConsumerRelease(["--released", version]), /Usage/);
  }
  for (const args of [["--released"], ["0.21.0"], ["--released", "0.21.0", "extra"]]) {
    assert.throws(() => parseConsumerRelease(args), /Usage/);
  }
});

test("released lockfiles accept pnpm settings but reject local dependency references", () => {
  for (const version of ["6.0", "9.0"]) {
    const lock = `lockfileVersion: '${version}'\nsettings:\n  excludeLinksFromLockfile: false\n`;
    assert.doesNotThrow(() => assertStandaloneLockfile(lock + "    version: 0.21.0\n", true));
  }
  for (const local of [
    "    version: file:../uzi",
    "  '@tomny-dev/uzi@file:../uzi':",
    "  /@tomny-dev/uzi@file:../uzi:",
    "    tarball: ./candidate-packages/uzi.tgz",
    "    version: workspace:*",
    "    version: link:../uzi",
  ]) {
    assert.throws(() => assertStandaloneLockfile(local, true));
  }
  assert.doesNotThrow(() => assertStandaloneLockfile("    version: file:./candidate-packages/uzi.tgz", false));
  assert.throws(() => assertStandaloneLockfile("    version: link:../uzi", false));
});
