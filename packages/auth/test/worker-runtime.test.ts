// @vitest-environment node
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build, type Plugin } from "esbuild";
import { createNativeD1Fixture, type FixtureMiniflare } from "./helpers/miniflare-d1.js";

const BASE_URL = "https://app.example.com";
const SECRET = "fixture-secret-0123456789abcdef0123456789";

/**
 * Better Auth optionally probes `node:sqlite` for its SQLite dialect. That
 * guarded probe is dead code in Workers (the D1 branch never reaches it), but
 * its dynamic import defeats static bundler analysis. Stub it at bundle time
 * for the pinned adapter so the fixture worker can be built; fail loudly if
 * the pinned dependency ever changes shape.
 */
const stubNodeSqliteProbe: Plugin = {
  name: "stub-node-sqlite-probe",
  setup(bundle) {
    bundle.onLoad({ filter: /kysely-adapter[/\\]dist[/\\]index\.mjs$/ }, async (args) => {
      const source = await readFile(args.path, "utf8");
      const pattern = /const nodeSqlite = "node:sqlite";\s*\(\{DatabaseSync\} = await import\([\s\S]*?nodeSqlite\s*\)\);/;
      if (!pattern.test(source)) {
        throw new Error(
          "node:sqlite probe pattern not found in the pinned @better-auth/kysely-adapter; update the fixture bundler stub",
        );
      }
      return {
        contents: source.replace(
          pattern,
          'const nodeSqlite = "node:sqlite";\n\t\t\t({DatabaseSync} = await Promise.reject(Object.assign(new Error("node:sqlite is unavailable in Workers"), { code: "ERR_UNKNOWN_BUILTIN_MODULE" })));',
        ),
        loader: "js",
      };
    });
  },
};

describe("the shipped module runs inside a real Worker with native D1", () => {
  let fixture: FixtureMiniflare;
  let bundleDir: string;

  beforeAll(async () => {
    // Bundle under the package's node_modules cache: workerd rejects script
    // paths that escape the runtime starting directory with ".." segments, so
    // the bundle must stay below the current working directory.
    bundleDir = join(import.meta.dirname, "..", "node_modules", ".cache", "uzi-auth-worker");
    await build({
      absWorkingDir: join(import.meta.dirname, ".."),
      entryPoints: ["test/fixtures/auth-worker.ts"],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2024",
      outfile: join(bundleDir, "auth-worker.mjs"),
      plugins: [stubNodeSqliteProbe],
      logLevel: "silent",
    });
    fixture = await createNativeD1Fixture(join(bundleDir, "auth-worker.mjs"), {
      SECRET,
      BASE_URL,
    });
  }, 180_000);

  afterAll(async () => {
    await fixture?.dispose();
    if (bundleDir) await rm(bundleDir, { recursive: true, force: true });
  });

  /** Minimal fetch init shape accepted by miniflare's dispatchFetch. */
  const dispatch = (path: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) =>
    fixture.mf.dispatchFetch(BASE_URL + path, init);

  it("serves signup with secure cookies from inside workerd", async () => {
    const res = await dispatch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL },
      body: JSON.stringify({ email: "worker@example.com", password: "Testpassword123!", name: "Worker" }),
    });
    expect(res.status).toBe(200);
    const cookies = res.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/Secure/i);
      expect(cookie).toMatch(/HttpOnly/i);
    }
  });

  it("reads the session back through the worker", async () => {
    const signin = await dispatch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL },
      body: JSON.stringify({ email: "worker@example.com", password: "Testpassword123!" }),
    });
    expect(signin.status).toBe(200);
    const cookie = signin.headers.getSetCookie()[0].split(";")[0];
    const session = await dispatch("/api/auth/get-session", { headers: { cookie } });
    expect(session.status).toBe(200);
    const body = (await session.json()) as { user: { email: string } };
    expect(body.user.email).toBe("worker@example.com");
  });

  it("rejects cross-origin POSTs inside workerd", async () => {
    const res = await dispatch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example.com" },
      body: JSON.stringify({ email: "worker@example.com", password: "Testpassword123!" }),
    });
    expect(res.status).toBe(403);
  });

  it("runs the app-owned email callback inside the worker", async () => {
    await dispatch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL },
      body: JSON.stringify({ email: "verify-me@example.com", password: "Testpassword123!", name: "Verify" }),
    });
    const emails = await dispatch("/fixture/last-email");
    const body = (await emails.json()) as { urls: string[] };
    expect(body.urls.some((url) => url.includes("verify-me@example.com") || url.includes("/api/auth/verify-email"))).toBe(true);
  });
});