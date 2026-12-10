import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { unstable_dev } from "wrangler";

// Runtime compatibility fixture for the Next.js/OpenNext claim in issue #170:
// build this example through the pinned OpenNext/Cloudflare adapter pipeline
// and execute the produced Worker against a disposable local D1 database with
// the example's own migrations applied. No deployment, no live resources and
// no credentials are involved; the D1 state lives in a temporary directory
// that is removed after the run.
//
// The Worker is executed through wrangler's local dev pipeline (the same
// bundling + workerd/miniflare runtime `wrangler dev` and deployment use),
// not by handing the raw `.open-next` module graph to workerd directly:
// Next.js 16 ships CJS internals (for example next/dist/server/dev/browser-logs)
// whose top-level `require(...)` calls survive the adapter's platform:node
// server bundle and cannot be evaluated in a workerd ESM module graph. The
// wrangler pipeline resolves them exactly like the production bundle step, so
// this fixture exercises the Worker an application would actually run.

const EXAMPLE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OPEN_NEXT_DIR = join(EXAMPLE_ROOT, ".open-next");
const WORKER_PATH = join(OPEN_NEXT_DIR, "worker.js");
// The local dev pipeline serves http and rewrites https origins to it, so the
// fixture uses the example's documented loopback development origin; the same
// origin rules (exact match, loopback opt-in) apply as in production.
const BASE_URL = "http://localhost:3000";
const FIXTURE_SECRET = "opennext-runtime-fixture-secret-0123456789";

// The adapter template's default compatibility date; the pinned workerd
// (via the lockfile-pinned wrangler) accepts any date up to its own version.
const COMPATIBILITY_DATE = "2026-08-01";

/** Application sources whose modification invalidates a previously built worker. */
function sourceFiles() {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  for (const dir of ["app", "lib"]) walk(join(EXAMPLE_ROOT, dir));
  for (const file of ["next.config.mjs", "open-next.config.ts", "package.json"]) {
    files.push(join(EXAMPLE_ROOT, file));
  }
  return files;
}

function needsOpenNextBuild() {
  if (!existsSync(WORKER_PATH)) return true;
  const workerMtimeMs = statSync(WORKER_PATH).mtimeMs;
  return sourceFiles().some(
    (file) => existsSync(file) && statSync(file).mtimeMs > workerMtimeMs,
  );
}

function buildOpenNextWorker() {
  const result = spawnSync(
    join(EXAMPLE_ROOT, "node_modules", ".bin", "opennextjs-cloudflare"),
    ["build"],
    {
      cwd: EXAMPLE_ROOT,
      env: { ...process.env, SKIP_WRANGLER_CONFIG_CHECK: "yes" },
      stdio: "inherit",
    },
  );
  assert.equal(result.status, 0, "opennextjs-cloudflare build failed");
  assert.ok(existsSync(WORKER_PATH), "the OpenNext build did not produce .open-next/worker.js");
}

let worker;
let persistDir;

before(async () => {
  if (needsOpenNextBuild()) buildOpenNextWorker();
  persistDir = mkdtempSync(join(tmpdir(), "uzi-auth-next-opennext-"));
  worker = await unstable_dev(WORKER_PATH, {
    local: true,
    ip: "127.0.0.1",
    port: 0,
    moduleRoot: OPEN_NEXT_DIR,
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    vars: { AUTH_SECRET: FIXTURE_SECRET, AUTH_BASE_URL: BASE_URL },
    experimental: {
      d1Databases: [
        {
          binding: "DB",
          database_name: "auth-next-opennext-fixture",
          database_id: "00000000-0000-4000-8000-000000000000",
        },
      ],
      disableExperimentalWarning: true,
    },
    persistTo: persistDir,
    logLevel: "none",
  });
});

after(async () => {
  await worker?.stop();
  if (persistDir) rmSync(persistDir, { recursive: true, force: true });
});

/**
 * The disposable D1 database file behind the worker's DB binding. The example
 * owns its schema, so migrations are applied by the app itself on the first
 * request; this reads the same database an operator would inspect.
 */
function openD1() {
  const dir = join(persistDir, "v3", "d1", "miniflare-D1DatabaseObject");
  const files = existsSync(dir)
    ? readdirSync(dir).filter((file) => file.endsWith(".sqlite") && !file.startsWith("metadata"))
    : [];
  assert.equal(files.length, 1, "expected exactly one fixture D1 database file");
  return new DatabaseSync(join(dir, files[0]));
}

const dispatch = (path, init) => worker.fetch(BASE_URL + path, init);

const postJson = (path, body, headers = {}) =>
  dispatch("/api/auth" + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE_URL, ...headers },
    body: JSON.stringify(body),
  });

function cookieHeader(response) {
  const setCookies = response.headers.getSetCookie();
  assert.ok(setCookies.length > 0, "expected the auth response to set cookies");
  return setCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe("OpenNext-built worker runs against disposable D1 (real workerd, real Better Auth)", () => {
  it("applies the example's migrations and persists signup from inside the worker", async () => {
    // The first request makes the Worker apply the example's own migrations
    // (generated from the pinned Better Auth install) to the D1 binding.
    const signup = await postJson("/sign-up/email", {
      email: "opennext-signup@example.com",
      password: "Correct-Horse-Battery-Staple",
      name: "OpenNext Signup",
    });
    assert.equal(signup.status, 200);
    const cookies = signup.headers.getSetCookie();
    assert.ok(cookies.length > 0, "expected a session cookie");
    for (const cookie of cookies) {
      // The loopback http development origin correctly gets HttpOnly cookies;
      // the Secure flag follows the https base URL and is covered by the
      // native D1 fixtures in packages/auth.
      assert.match(cookie, /HttpOnly/i);
    }

    const db = openD1();
    try {
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name);
      for (const table of ["user", "session", "account", "verification", "rateLimit"]) {
        assert.ok(tables.includes(table), `expected migration table ${table} in D1`);
      }
      const rows = db.prepare('SELECT email FROM "user" WHERE email = ?').all("opennext-signup@example.com");
      assert.equal(rows.length, 1, "expected the signup to persist exactly one user row");
      assert.equal(rows[0].email, "opennext-signup@example.com");
    } finally {
      db.close();
    }
  });

  it("reads the authenticated session back through the worker", async () => {
    const signup = await postJson("/sign-up/email", {
      email: "opennext-session@example.com",
      password: "Correct-Horse-Battery-Staple",
      name: "OpenNext Session",
    });
    assert.equal(signup.status, 200);
    const cookie = cookieHeader(signup);

    const session = await dispatch("/api/auth/get-session", { headers: { cookie } });
    assert.equal(session.status, 200);
    const sessionJson = await session.json();
    assert.equal(sessionJson.user.email, "opennext-session@example.com");
  });

  it("rejects the session after revocation", async () => {
    const signup = await postJson("/sign-up/email", {
      email: "opennext-revoke@example.com",
      password: "Correct-Horse-Battery-Staple",
      name: "OpenNext Revoke",
    });
    assert.equal(signup.status, 200);
    const cookie = cookieHeader(signup);

    const readBefore = await dispatch("/api/auth/get-session", { headers: { cookie } });
    assert.equal(readBefore.status, 200);
    assert.equal((await readBefore.json()).user.email, "opennext-revoke@example.com");

    const dbBefore = openD1();
    let sessionsBefore;
    try {
      sessionsBefore = dbBefore.prepare('SELECT COUNT(*) AS n FROM "session"').get().n;
    } finally {
      dbBefore.close();
    }

    const signout = await postJson("/sign-out", {}, { cookie });
    assert.equal(signout.status, 200);

    // Database-backed sessions: the revoked session is rejected immediately.
    const readAfter = await dispatch("/api/auth/get-session", { headers: { cookie } });
    assert.equal(readAfter.status, 200);
    assert.equal(await readAfter.json(), null);

    const dbAfter = openD1();
    try {
      assert.equal(
        dbAfter.prepare('SELECT COUNT(*) AS n FROM "session"').get().n,
        sessionsBefore - 1,
        "expected the revoked session row to be removed from D1",
      );
    } finally {
      dbAfter.close();
    }
  });

  it("rejects cross-origin sign-in calls and processes the trusted origin", async () => {
    // The pinned Better Auth install enforces the same exact trusted-origin
    // rule inside the worker as on the Node route path: a state-changing
    // request whose Origin is not trusted fails closed with 403 before the
    // endpoint runs. This case uses /sign-in/email rather than
    // /sign-up/email because Better Auth rate-limits sign-up paths to 3
    // requests per 10s window and the tests above already consume that
    // budget; sign-in carries the same form-CSRF origin enforcement with a
    // fresh budget, and every request above is itself accepted with the
    // trusted loopback origin.
    const crossOrigin = await postJson(
      "/sign-in/email",
      {
        email: "opennext-cross-origin@example.com",
        password: "cross-origin-password-123",
      },
      { origin: "https://evil.example.com" },
    );
    assert.equal(crossOrigin.status, 403);

    // The identical request from the trusted origin passes origin
    // enforcement and reaches credential validation: 401 for the unknown
    // account, not 403 — the rejection above is origin-specific.
    const trusted = await postJson("/sign-in/email", {
      email: "opennext-cross-origin@example.com",
      password: "cross-origin-password-123",
    });
    assert.equal(trusted.status, 401);
  });
});