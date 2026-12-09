import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConsumerRelease } from "./pack-consumer-archive.mjs";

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
