import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const workflow = readFileSync(".github/workflows/cloudflare-deploy.yml", "utf8");
const match = workflow.match(/node --input-type=module <<'READINESS'\n([\s\S]*?)\n\s*READINESS\n/);
assert.ok(match, "Readiness script missing");
const body = match[1].replace(/^\s*import .*;\s*$/gm, "");
async function probe(statuses, address = "https://demo.example/") {
  let now = 0;
  let calls = 0;
  const lines = [];
  const result = await runInNewContext("(async () => {" + body + "})()", {
    URL, AbortSignal,
    performance: { now: () => now },
    sleep: async (ms) => { now += ms; },
    process: { env: { SMOKE_URL: address }, exit: (code) => { throw { exit: code }; } },
    console: { log: (line) => lines.push(line) },
    fetch: async (_, options) => {
      assert.equal(options.redirect, "manual");
      const status = statuses[Math.min(calls++, statuses.length - 1)];
      if (status === "network") throw new TypeError("network");
      return { status, ok: status >= 200 && status < 300 };
    },
  }).then(() => ({ success: false }), (error) => ({ success: error.exit === 0, error: error.message }));
  return { ...result, calls, now, lines };
}
const transient = await probe([404, 503, "network", 200]);
assert.equal(transient.success, true);
assert.equal(transient.calls, 4);
const permanent = await probe([404]);
assert.equal(permanent.success, false);
assert.match(permanent.error, /deadline exceeded: HTTP 404/);
assert.equal(permanent.now, 60000);
for (const status of [301, 401, 403]) {
  const result = await probe([status, 200]);
  assert.equal(result.success, false);
  assert.equal(result.calls, 1);
  assert.match(result.error, /Non-retryable/);
}
assert.equal((await probe([204])).success, true);
assert.equal((await probe([200], "http://demo.example/")).calls, 0);
console.log("Cloudflare readiness regression checks passed");
