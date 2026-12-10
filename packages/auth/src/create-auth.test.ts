// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "./create-auth.js";
import { UziAuthConfigError, UziAuthRequiredError } from "./errors.js";
import { buildUziAuthOptions, type UziAuthConfig } from "./options.js";
import { getSession, requireSession } from "./session.js";

const BASE_URL = "https://app.example.com";
const SECRET = "integration-secret-0123456789abcdef0123456789";

interface CapturedEmail {
  to: string;
  url: string;
  token: string;
}

function makeConfig(db: DatabaseSync, captured: { verification: CapturedEmail[]; reset: CapturedEmail[] }): UziAuthConfig {
  return {
    betterAuth: betterAuth,
    database: db,
    secret: SECRET,
    baseURL: BASE_URL,
    // The functional flows below make many sign-in/sign-up calls; raise the
    // library's built-in brute-force rules for them. The dedicated rate-limit
    // test replaces rateLimit entirely and keeps the strict defaults.
    rateLimit: {
      window: 60,
      max: 1000,
      customRules: {
        "/sign-in/email": { window: 60, max: 1000 },
        "/sign-up/email": { window: 60, max: 1000 },
        "/request-password-reset": { window: 60, max: 1000 },
      },
    },
    emailAndPassword: {
      enabled: true,
      sendResetPassword: async ({ user, url, token }) => {
        captured.reset.push({ to: user.email, url, token });
      },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, url, token }) => {
        captured.verification.push({ to: user.email, url, token });
      },
    },
  };
}

function originHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { "content-type": "application/json", origin: BASE_URL, ...extra };
}

describe("createAuth with the real pinned Better Auth", () => {
  let db: DatabaseSync;
  let captured: { verification: CapturedEmail[]; reset: CapturedEmail[] };
  let auth: ReturnType<typeof createAuth>;

  beforeAll(async () => {
    db = new DatabaseSync(":memory:");
    captured = { verification: [], reset: [] };
    const config = makeConfig(db, captured);
    const { runMigrations } = await getMigrations(buildUziAuthOptions(config), {
      throwOnUnsafe: false,
    });
    await runMigrations();
    auth = createAuth(config);
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = originHeaders()) =>
    auth.handler(
      new Request(BASE_URL + "/api/auth" + path, { method: "POST", headers, body: JSON.stringify(body) }),
    );

  it("creates the instance through the injected factory with enforced options", () => {
    expect(auth.auth).toBeDefined();
    expect(auth.auth.options.rateLimit).toMatchObject({ storage: "database", enabled: true });
    expect(auth.auth.options.trustedOrigins).toContain(BASE_URL);
  });

  it("refuses invalid configuration before ever calling the factory", () => {
    let called = false;
    const spy = (() => {
      called = true;
      return {} as never;
    }) as UziAuthConfig["betterAuth"];
    expect(() =>
      createAuth({ ...makeConfig(db, captured), betterAuth: spy, baseURL: "http://app.example.com" }),
    ).toThrow(UziAuthConfigError);
    expect(called).toBe(false);
  });

  it("signs a user up, verifies email, and reads the session", async () => {
    const signup = await post("/sign-up/email", {
      email: "alice@example.com",
      password: "Testpassword123!",
      name: "Alice",
    });
    expect(signup.status).toBe(200);
    const cookies = signup.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    // HTTPS base URL: session cookies must be Secure and HttpOnly.
    for (const cookie of cookies) {
      expect(cookie).toMatch(/Secure/i);
      expect(cookie).toMatch(/HttpOnly/i);
    }
    expect(captured.verification.map((mail) => mail.to)).toContain("alice@example.com");

    const verifyUrl = new URL(captured.verification[0].url);
    const verified = await auth.handler(new Request(verifyUrl.toString()));
    expect(verified.status).toBeGreaterThanOrEqual(300);
    const row = db.prepare("SELECT emailVerified FROM user WHERE email = ?").get("alice@example.com") as {
      emailVerified: number;
    };
    expect(row.emailVerified).toBe(1);

    const cookie = cookies[0].split(";")[0];
    const session = await auth.getSession(new Request(BASE_URL + "/api/auth/get-session", { headers: { cookie } }));
    expect(session?.user.email).toBe("alice@example.com");
  });

  it("requires a session and rejects unauthenticated, forged and expired sessions", async () => {
    await expect(requireSession(auth.auth, new Request(BASE_URL + "/", { headers: {} }))).rejects.toThrow(
      UziAuthRequiredError,
    );
    expect(await getSession(auth.auth, new Request(BASE_URL + "/", { headers: {} }))).toBeNull();
    expect(
      await getSession(auth.auth, new Request(BASE_URL + "/", { headers: { cookie: "better-auth.session_token=forged" } })),
    ).toBeNull();
  });

  it("blocks cross-origin requests (CSRF)", async () => {
    const crossOrigin = await post("/sign-in/email", { email: "x@example.com", password: "whatever12345" }, {
      "content-type": "application/json",
      origin: "https://evil.example.com",
    });
    expect(crossOrigin.status).toBe(403);
    const sameOrigin = await post("/sign-up/email", {
      email: "bob@example.com",
      password: "Testpassword123!",
      name: "Bob",
    });
    expect(sameOrigin.status).toBe(200);
  });

  it("supports the full recovery flow and revokes sessions on reset", async () => {
    const signup = await post("/sign-up/email", {
      email: "carol@example.com",
      password: "Testpassword123!",
      name: "Carol",
    });
    const cookie = signup.headers.getSetCookie()[0].split(";")[0];

    const requestReset = await post("/request-password-reset", { email: "carol@example.com" });
    expect(requestReset.status).toBe(200);
    expect(captured.reset.map((mail) => mail.to)).toContain("carol@example.com");

    const reset = await post("/reset-password", {
      token: captured.reset.at(-1)!.token,
      newPassword: "NewTestpassword123!",
    });
    expect(reset.status).toBe(200);

    // The enforced revocation-on-reset killed the pre-reset session.
    expect(await getSession(auth.auth, new Request(BASE_URL + "/", { headers: { cookie } }))).toBeNull();

    const oldPassword = await post("/sign-in/email", { email: "carol@example.com", password: "Testpassword123!" });
    expect(oldPassword.status).toBe(401);
    const newPassword = await post("/sign-in/email", { email: "carol@example.com", password: "NewTestpassword123!" });
    expect(newPassword.status).toBe(200);
  });

  it("answers recovery requests for unknown emails neutrally", async () => {
    const unknown = await post("/request-password-reset", { email: "nobody@example.com" });
    const known = await post("/request-password-reset", { email: "alice@example.com" });
    expect(unknown.status).toBe(known.status);
    expect(await unknown.text()).toBe(await known.text());
  });

  it("revokes sessions on sign-out and honors expiry", async () => {
    const signin = await post("/sign-in/email", { email: "bob@example.com", password: "Testpassword123!" });
    const cookie = signin.headers.getSetCookie()[0].split(";")[0];
    const signout = await post("/sign-out", {}, originHeaders({ cookie }));
    expect(signout.status).toBe(200);
    expect(await getSession(auth.auth, new Request(BASE_URL + "/", { headers: { cookie } }))).toBeNull();

    const signin2 = await post("/sign-in/email", { email: "bob@example.com", password: "Testpassword123!" });
    const cookie2 = signin2.headers.getSetCookie()[0].split(";")[0];
    db.exec("UPDATE session SET expiresAt = '2020-01-01T00:00:00.000Z'");
    expect(await getSession(auth.auth, new Request(BASE_URL + "/", { headers: { cookie: cookie2 } }))).toBeNull();
  });

  it("rate-limits with database-backed counters", async () => {
    // A fresh database keeps the counter isolated from earlier flows.
    const freshDb = new DatabaseSync(":memory:");
    const freshCaptured = { verification: [], reset: [] };
    const config = makeConfig(freshDb, freshCaptured);
    const { runMigrations } = await getMigrations(buildUziAuthOptions(config), { throwOnUnsafe: false });
    await runMigrations();
    const limited = createAuth({ ...config, rateLimit: { window: 60, max: 3 } });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await limited.handler(
        new Request(BASE_URL + "/api/auth/sign-in/email", {
          method: "POST",
          headers: originHeaders(),
          body: JSON.stringify({ email: "ratelimit@example.com", password: "Testpassword123!" }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(3)).toEqual([429, 429]);
    expect(statuses[0]).not.toBe(429);
    const rows = freshDb.prepare('SELECT "count" AS hits FROM rateLimit').all() as { hits: number }[];
    expect(rows.length).toBeGreaterThan(0);
  });
});