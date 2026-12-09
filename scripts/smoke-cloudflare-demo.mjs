import assert from "node:assert/strict";

const args = process.argv.slice(2);
const local = args.length === 1 && args[0] === "--local";
if (args.length !== 0 && !local) throw new Error("Usage: smoke-cloudflare-demo.mjs [--local]");

const address = process.env.CLOUDFLARE_SMOKE_URL ?? "";
const workerName = process.env.CLOUDFLARE_WORKER_NAME ?? "";
const url = new URL(local ? "http://127.0.0.1:8787/" : address);
if (!local && (url.protocol !== "https:" || url.username || url.password || url.port ||
    !/^[a-z0-9.-]+$/.test(url.hostname) || !url.hostname.endsWith(".workers.dev") ||
    !url.hostname.startsWith(workerName + ".") ||
    !["/", "/api/health"].includes(url.pathname) || url.search || url.hash)) {
  throw new Error("CLOUDFLARE_SMOKE_URL must be the HTTPS workers.dev health URL of the configured demo Worker");
}

async function request(path, expectedStatus = 200) {
  const response = await fetch(new URL(path, url), {
    redirect: "error",
    headers: { accept: path === "/" ? "text/html" : "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(response.status, expectedStatus, `${path}: HTTP ${response.status}`);
  return response;
}

const home = await request("/");
assert.match(await home.text(), /Uzi Cloudflare example/);
const health = await request("/api/health");
assert.deepEqual(await health.json(), { ok: true });
const items = await request("/api/items");
const body = await items.json();
assert.ok(Array.isArray(body.items), "D1 API must return an items array");
assert.ok(body.items.some((item) => item.id === 1 && item.title === "Uzi and D1 are connected"),
  "D1 API must return the seed record from 0001_items.sql");
if (local) {
  assert.equal(items.headers.get("cache-control"), "no-store");
  const missing = await request("/api/not-a-route", 404);
  assert.equal((await missing.json()).error.code, "NOT_FOUND");
}
console.log(`Cloudflare ${local ? "local Worker" : "demo"} smoke tests passed: frontend, Worker health and D1 query`);
