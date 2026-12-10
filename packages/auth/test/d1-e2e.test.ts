// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "../src/index.js";
import { UziAuthRequiredError } from "../src/index.js";
import { buildUziAuthOptions, type UziAuthConfig } from "../src/options.js";
import { createNativeD1Fixture, readMigrationSql, type FixtureMiniflare } from "./helpers/miniflare-d1.js";

const BASE_URL = "https://app.example.com";
const SECRET = "fixture-secret-0123456789abcdef0123456789";

interface CapturedEmail {
  to: string;
  url: string;
  token: string;
}

/** The canonical fixture configuration; also used by the migration drift guard. */
function fixtureConfig(
  db: UziAuthConfig["database"],
  captured?: { verification: CapturedEmail[]; reset: CapturedEmail[] },
  overrides: Partial<UziAuthConfig> = {},
): UziAuthConfig {
  return {
    betterAuth,
    database: db,
    secret: SECRET,
    baseURL: BASE_URL,
    // Functional flows make many sign-in/sign-up calls; relax the library's
    // built-in brute-force rules for them (the strict-defaults test below
    // replaces rateLimit entirely).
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
      sendResetPassword: captured
        ? async ({ user, url, token }) => {
            captured.reset.push({ to: user.email, url, token });
          }
        : async () => {},
    },
    emailVerification: {
      sendVerificationEmail: captured
        ? async ({ user, url, token }) => {
            captured.verification.push({ to: user.email, url, token });
          }
        : async () => {},
    },
    ...overrides,
  };
}

function originHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { "content-type": "application/json", origin: BASE_URL, ...extra };
}

describe("native Workers/D1 fixture (real workerd D1, real Better Auth)", () => {
  let fixture: FixtureMiniflare;
  let captured: { verification: CapturedEmail[]; reset: CapturedEmail[] };
  let auth: ReturnType<typeof createAuth>;

  beforeAll(async () => {
    fixture = await createNativeD1Fixture();
    captured = { verification: [], reset: [] };
    auth = createAuth(fixtureConfig(fixture.db, captured));
  }, 120_000);

  afterAll(async () => {
    await fixture?.dispose();
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = originHeaders()) =>
    auth.handler(
      new Request(BASE_URL + "/api/auth" + path, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );

  it("keeps the committed app-owned migration in sync with the pinned library", async () => {
    const { compileMigrations } = await getMigrations(
      buildUziAuthOptions(fixtureConfig(new DatabaseSync(":memory:"))),
      { throwOnUnsafe: false },
    );
    expect(await compileMigrations()).toBe((await readMigrationSql()).trim());
  });

  it("serves signup, email verification and sessions entirely on native D1", async () => {
    const signup = await post("/sign-up/email", {
      email: "d1user@example.com",
      password: "Testpassword123!",
      name: "D1 User",
    });
    expect(signup.status).toBe(200);
    const cookies = signup.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/Secure/i);
      expect(cookie).toMatch(/HttpOnly/i);
    }

    expect(captured.verification.map((mail) => mail.to)).toContain("d1user@example.com");
    const verified = await auth.handler(new Request(captured.verification[0].url));
    expect(verified.status).toBeGreaterThanOrEqual(300);
    const row = await fixture.db
      .prepare("SELECT emailVerified FROM \"user\" WHERE email = ?")
      .bind("d1user@example.com")
      .first<{ emailVerified: number }>();
    expect(row?.emailVerified).toBe(1);

    const cookie = cookies[0].split(";")[0];
    const session = await auth.getSession(
      new Request(BASE_URL + "/api/auth/get-session", { headers: { cookie } }),
    );
    expect(session?.user.email).toBe("d1user@example.com");

    await expect(
      auth.requireSession(new Request(BASE_URL + "/", { headers: {} })),
    ).rejects.toThrow(UziAuthRequiredError);
  });

  it("blocks cross-origin requests against native D1", async () => {
    const crossOrigin = await post(
      "/sign-in/email",
      { email: "x@example.com", password: "whatever12345" },
      { "content-type": "application/json", origin: "https://evil.example.com" },
    );
    expect(crossOrigin.status).toBe(403);
  });

  it("runs the recovery flow and revokes sessions on native D1", async () => {
    const signup = await post("/sign-up/email", {
      email: "d1reset@example.com",
      password: "Testpassword123!",
      name: "D1 Reset",
    });
    const cookie = signup.headers.getSetCookie()[0].split(";")[0];

    await post("/request-password-reset", { email: "d1reset@example.com" });
    const reset = await post("/reset-password", {
      token: captured.reset.at(-1)!.token,
      newPassword: "NewTestpassword123!",
    });
    expect(reset.status).toBe(200);

    expect(
      await auth.getSession(new Request(BASE_URL + "/", { headers: { cookie } })),
    ).toBeNull();

    const oldPassword = await post("/sign-in/email", {
      email: "d1reset@example.com",
      password: "Testpassword123!",
    });
    expect(oldPassword.status).toBe(401);
    const newPassword = await post("/sign-in/email", {
      email: "d1reset@example.com",
      password: "NewTestpassword123!",
    });
    expect(newPassword.status).toBe(200);
  });

  it("isolates session management by account and revokes only the selected sessions", async () => {
    const signup = async (email: string) => {
      const response = await post("/sign-up/email", {
        email, password: "Testpassword123!", name: "Session fixture",
      });
      expect(response.status).toBe(200);
      return response.headers.getSetCookie()[0].split(";")[0];
    };
    const signin = async (email: string) => {
      const response = await post("/sign-in/email", { email, password: "Testpassword123!" });
      expect(response.status).toBe(200);
      return response.headers.getSetCookie()[0].split(";")[0];
    };
    const sessionFor = (cookie: string) =>
      auth.getSession(new Request(BASE_URL + "/", { headers: { cookie } }));
    const list = async (cookie: string) => {
      const response = await auth.handler(
        new Request(BASE_URL + "/api/auth/list-sessions", { headers: { cookie } }),
      );
      expect(response.status).toBe(200);
      return await response.json() as Array<{ id: string; token: string }>;
    };

    const email = "session-owner@example.com";
    const current = await signup(email);
    const selected = await signin(email);
    const remaining = await signin(email);
    const unrelated = await signup("other-session-owner@example.com");
    const ownerSessions = await list(current);
    const otherSessions = await list(unrelated);
    expect(ownerSessions).toHaveLength(3);
    expect(otherSessions).toHaveLength(1);
    expect(ownerSessions.some((session) => session.id === otherSessions[0].id)).toBe(false);

    const selectedId = (await sessionFor(selected))?.session.id;
    const target = ownerSessions.find((session) => session.id === selectedId);
    expect(target?.token).toBeTruthy();

    // A different authenticated account must never revoke the owner's session.
    const crossAccount = await post("/revoke-session", { token: target!.token }, originHeaders({ cookie: unrelated }));
    expect(crossAccount.status).toBeLessThan(500);
    expect(await sessionFor(selected)).not.toBeNull();
    expect(await list(current)).toHaveLength(3);

    const revoked = await post("/revoke-session", { token: target!.token }, originHeaders({ cookie: current }));
    expect(revoked.status).toBe(200);
    expect(await sessionFor(selected)).toBeNull();
    expect(await sessionFor(current)).not.toBeNull();
    expect(await sessionFor(remaining)).not.toBeNull();
    expect(await list(current)).toHaveLength(2);

    const revokedOthers = await post("/revoke-other-sessions", {}, originHeaders({ cookie: current }));
    expect(revokedOthers.status).toBe(200);
    expect(await sessionFor(remaining)).toBeNull();
    expect(await sessionFor(current)).not.toBeNull();
    expect(await sessionFor(unrelated)).not.toBeNull();
    expect(await list(current)).toHaveLength(1);
    // The flow performs many password hashes; keep a generous explicit budget
    // so slow or loaded runners never turn this into a timeout flake.
  }, 30_000);

  it("rejects revoked and expired sessions stored in native D1", async () => {
    const signin = await post("/sign-in/email", {
      email: "d1user@example.com",
      password: "Testpassword123!",
    });
    const cookie = signin.headers.getSetCookie()[0].split(";")[0];

    const signout = await post("/sign-out", {}, originHeaders({ cookie }));
    expect(signout.status).toBe(200);
    expect(await auth.getSession(new Request(BASE_URL + "/", { headers: { cookie } }))).toBeNull();

    const signin2 = await post("/sign-in/email", {
      email: "d1user@example.com",
      password: "Testpassword123!",
    });
    const cookie2 = signin2.headers.getSetCookie()[0].split(";")[0];
    // Sessions are stored with a transformed token, so expire every session
    // row directly — the authoritative read must then reject the cookie.
    await fixture.db
      .prepare("UPDATE \"session\" SET expiresAt = ?")
      .bind("2020-01-01T00:00:00.000Z")
      .run();
    expect(await auth.getSession(new Request(BASE_URL + "/", { headers: { cookie: cookie2 } }))).toBeNull();
  });
});

describe("database-backed rate limiting on native D1", () => {
  let fixture: FixtureMiniflare;

  beforeAll(async () => {
    fixture = await createNativeD1Fixture();
  }, 120_000);

  afterAll(async () => {
    await fixture?.dispose();
  });

  it("counts attempts in the rateLimit table and returns 429", async () => {
    const strict = createAuth(
      fixtureConfig(fixture.db, undefined, {
        rateLimit: { window: 60, max: 3 },
      }),
    );
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await strict.handler(
        new Request(BASE_URL + "/api/auth/sign-in/email", {
          method: "POST",
          headers: originHeaders(),
          body: JSON.stringify({ email: "ratelimit@example.com", password: "Testpassword123!" }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses[0]).not.toBe(429);
    expect(statuses.slice(3)).toEqual([429, 429]);
    const rows = await fixture.db
      .prepare('SELECT "count" AS hits FROM rateLimit')
      .all<{ hits: number }>();
    expect(rows.results.length).toBeGreaterThan(0);
  });
});