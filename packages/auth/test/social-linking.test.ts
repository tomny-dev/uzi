// @vitest-environment node
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { betterAuth } from "better-auth";
import { createAuth } from "../src/index.js";
import type { UziAuthConfig } from "../src/options.js";
import { createNativeD1Fixture, type FixtureMiniflare } from "./helpers/miniflare-d1.js";

const BASE_URL = "https://linking.example.com";
const CALLBACK_PATH = "/api/auth/callback/gitlab";
const successLocation = BASE_URL + CALLBACK_PATH;
// Disposable fixture values, assembled to stay clearly non-secret.
const FIXTURE_SIGNING_KEY = ["linking-fixture", "signing-value", "alpha-bravo", "charlie-delta", "echo-foxtrot", "0123456789"].join("-");
const FIXTURE_PASSWORD = ["Fixture", "Password", "123!"].join("");

/** The subset of the GitLab user profile this fixture's synthetic provider returns. */
interface SyntheticProfile {
  id: number;
  username: string;
  email: string;
  name: string;
  state: string;
  locked: boolean;
  avatar_url: string;
  email_verified: boolean;
}

interface SyntheticIdP {
  url: string;
  close(): Promise<void>;
}

/**
 * A disposable, loopback-only identity provider speaking the small slice of
 * the GitLab OAuth2 protocol the pinned Better Auth install drives:
 * `/oauth/authorize` (redirect with code and state), `/oauth/token`
 * (access-token response) and `/api/v4/user` (profile). Nothing here is a
 * real provider, no credentials leave the machine, and no external service
 * is contacted.
 */
async function startSyntheticIdP(getProfile: () => SyntheticProfile): Promise<SyntheticIdP> {
  let issued = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/oauth/authorize") {
      const redirectUri = url.searchParams.get("redirect_uri");
      const state = url.searchParams.get("state");
      if (!redirectUri || !state) {
        res.writeHead(400);
        res.end();
        return;
      }
      issued += 1;
      const separator = redirectUri.includes("?") ? "&" : "?";
      res.writeHead(302, {
        location: `${redirectUri}${separator}code=synthetic-code-${issued}&state=${encodeURIComponent(state)}`,
      });
      res.end();
      return;
    }
    if (req.method === "POST" && url.pathname === "/oauth/token") {
      req.resume();
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            access_token: "synthetic-access-token",
            token_type: "bearer",
            expires_in: 3600,
          }),
        );
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/v4/user") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(getProfile()));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function originHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { "content-type": "application/json", origin: BASE_URL, ...extra };
}

describe("account linking on native D1 with a synthetic identity provider", () => {
  let fixture: FixtureMiniflare;
  let idp: SyntheticIdP;
  let profile: SyntheticProfile;
  let verificationEmails: Array<{ to: string; url: string }>;
  type TestAuth = ReturnType<typeof createAuth>;
  let trustedAuth: TestAuth;
  let untrustedAuth: TestAuth;

  function fixtureConfig(
    database: UziAuthConfig["database"],
    overrides: Partial<UziAuthConfig> = {},
  ): UziAuthConfig {
    return {
      betterAuth,
      database,
      secret: FIXTURE_SIGNING_KEY,
      baseURL: BASE_URL,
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
        sendResetPassword: async () => {},
      },
      emailVerification: {
        sendVerificationEmail: async ({ user, url }) => {
          verificationEmails.push({ to: user.email, url });
        },
      },
      socialProviders: {
        gitlab: {
          clientId: "synthetic-client-id",
          clientSecret: "synthetic-client-value",
          issuer: idp.url,
        },
      },
      ...overrides,
    };
  }

  beforeAll(async () => {
    fixture = await createNativeD1Fixture();
    verificationEmails = [];
    profile = {
      id: 101,
      username: "synthetic-user",
      email: "linked@example.com",
      name: "Synthetic User",
      state: "active",
      locked: false,
      avatar_url: "https://linking.example.com/avatar.png",
      email_verified: true,
    };
    idp = await startSyntheticIdP(() => profile);
    trustedAuth = createAuth(
      fixtureConfig(fixture.db, {
        account: { accountLinking: { enabled: true, trustedProviders: ["gitlab"] } },
      }),
    );
    untrustedAuth = createAuth(fixtureConfig(fixture.db));
  }, 120_000);

  afterAll(async () => {
    await idp?.close();
    await fixture?.dispose();
  });

  const post = (auth: TestAuth, path: string, body: unknown, headers: Record<string, string> = originHeaders()) =>
    auth.handler(
      new Request(BASE_URL + "/api/auth" + path, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );

  /** Sign a user up through the credential flow and verify the captured link. */
  async function signUpAndVerify(auth: TestAuth, email: string) {
    const signup = await post(auth, "/sign-up/email", {
      email,
      password: FIXTURE_PASSWORD,
      name: "Link Fixture",
    });
    expect(signup.status).toBe(200);
    const mail = verificationEmails.find((candidate) => candidate.to === email);
    expect(mail).toBeTruthy();
    const verified = await auth.handler(new Request(mail!.url));
    expect(verified.status).toBeGreaterThanOrEqual(300);
    const row = await fixture.db
      .prepare("SELECT emailVerified FROM \"user\" WHERE email = ?")
      .bind(email)
      .first<{ emailVerified: number }>();
    expect(row?.emailVerified).toBe(1);
  }

  async function accountsFor(email: string): Promise<string[]> {
    const row = await fixture.db
      .prepare("SELECT id FROM \"user\" WHERE email = ?")
      .bind(email)
      .first<{ id: string }>();
    expect(row).toBeTruthy();
    const accounts = await fixture.db
      .prepare("SELECT providerId FROM \"account\" WHERE userId = ? ORDER BY providerId")
      .bind(row!.id)
      .all<{ providerId: string }>();
    return accounts.results.map((account) => account.providerId);
  }

  /**
   * Drive one full social sign-in against the synthetic provider: start the
   * flow, follow the real authorize redirect, and hand the provider callback
   * back to the auth handler exactly like a browser round-trip would.
   */
  async function socialSignIn(auth: TestAuth) {
    const callbackURL = BASE_URL + CALLBACK_PATH;
    const start = await post(auth, "/sign-in/social", { provider: "gitlab", callbackURL });
    expect(start.status).toBe(200);
    const payload = (await start.json()) as { url: string; redirect: boolean };
    expect(payload.redirect).toBe(true);
    const stateCookies = start.headers.getSetCookie();
    expect(stateCookies.length).toBeGreaterThan(0);
    const stateCookie = stateCookies.map((entry) => entry.split(";")[0]).join("; ");

    const authorize = await fetch(payload.url, { redirect: "manual" });
    expect(authorize.status).toBe(302);
    const location = authorize.headers.get("location");
    expect(location).toBeTruthy();
    const callback = new URL(location!);
    expect(callback.origin + callback.pathname).toBe(callbackURL);
    expect(callback.searchParams.get("code")).toBeTruthy();

    const result = await auth.handler(
      new Request(callback.toString(), { headers: originHeaders({ cookie: stateCookie }) }),
    );
    const sessionCookie = result.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .find((candidate) => /session/i.test(candidate.split("=")[0])) ?? null;
    return { result, sessionCookie };
  }

  it("links a trusted synthetic provider to the existing verified account", async () => {
    const email = "linked@example.com";
    await signUpAndVerify(trustedAuth, email);

    const { result, sessionCookie } = await socialSignIn(trustedAuth);
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe(successLocation);
    expect(sessionCookie).toBeTruthy();

    const users = await fixture.db
      .prepare("SELECT id FROM \"user\" WHERE email = ?")
      .bind(email)
      .all<{ id: string }>();
    expect(users.results).toHaveLength(1);
    expect(await accountsFor(email)).toEqual(["credential", "gitlab"]);

    const session = await trustedAuth.getSession(
      new Request(BASE_URL + "/", { headers: { cookie: sessionCookie! } }),
    );
    expect(session?.user.email).toBe(email);
  });

  it("never links a different-email identity into an existing account", async () => {
    const email = "owner@example.com";
    await signUpAndVerify(trustedAuth, email);

    profile = { ...profile, id: 202, email: "someone.else@example.com" };
    const { result } = await socialSignIn(trustedAuth);
    // The provider identity signs up as its own separate account instead.
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe(successLocation);

    expect(await accountsFor(email)).toEqual(["credential"]);
    expect(await accountsFor("someone.else@example.com")).toEqual(["gitlab"]);
  });

  it("refuses to link an unverified identity from an untrusted provider", async () => {
    const email = "unverified@example.com";
    await signUpAndVerify(trustedAuth, email);

    profile = { ...profile, id: 303, email_verified: false };
    const { result, sessionCookie } = await socialSignIn(untrustedAuth);
    // The callback fails closed: no session is granted and no account is linked.
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toContain("/error");
    expect(sessionCookie).toBeNull();
    expect(await accountsFor(email)).toEqual(["credential"]);
  });
});
