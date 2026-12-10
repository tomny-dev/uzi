// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "../src/index.js";
import { createNativeD1Fixture, type FixtureMiniflare } from "./helpers/miniflare-d1.js";

const BASE = "https://app.example.com";
const SUCCESS = BASE + "/linked";
const ERROR = BASE + "/link-error";
const CALLBACK = BASE + "/api/auth/callback/fixture";
const PROVIDER = "fixture";
const CLIENT = "fixture-client";
const CLIENT_SECRET = "fixture-client-secret";
const PASSWORD = "FixturePassword123!";

interface Profile {
  id: string;
  email: string;
  email_verified: boolean;
  name: string;
}

interface Grant {
  profile: Profile;
  challenge: string;
}

describe("OAuth account linking with native D1 and a loopback identity provider", () => {
  let fixture: FixtureMiniflare;
  let providerOrigin: string;
  const profiles = new Map<string, Profile>();
  const codes = new Map<string, Grant>();
  const tokens = new Map<string, Profile>();
  let exchanges = 0;

  // Only this ephemeral loopback server receives HTTP requests. The application
  // handler is called in-process; redirects to the synthetic app are never fetched.
  const server = createServer(async (request, response) => {
    const json = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    try {
      const url = new URL(request.url ?? "/", providerOrigin);
      if (request.method === "GET" && url.pathname === "/authorize") {
        const p = url.searchParams;
        const profile = profiles.get(p.get("login_hint") ?? "");
        const challenge = p.get("code_challenge");
        const state = p.get("state");
        if (!profile || !challenge || !state || p.get("code_challenge_method") !== "S256" ||
            p.get("client_id") !== CLIENT || p.get("redirect_uri") !== CALLBACK ||
            p.get("response_type") !== "code") {
          return json(400, { error: "invalid_request" });
        }
        const code = randomUUID();
        codes.set(code, { profile, challenge });
        const redirect = new URL(CALLBACK);
        redirect.searchParams.set("code", code);
        redirect.searchParams.set("state", state);
        response.writeHead(302, { location: redirect.href });
        response.end();
        return;
      }
      if (request.method === "POST" && url.pathname === "/token") {
        exchanges += 1;
        let body = "";
        for await (const chunk of request) body += String(chunk);
        const p = new URLSearchParams(body);
        const code = p.get("code") ?? "";
        const grant = codes.get(code);
        const challenge = createHash("sha256").update(p.get("code_verifier") ?? "").digest("base64url");
        if (!grant || grant.challenge !== challenge || p.get("grant_type") !== "authorization_code" ||
            p.get("client_id") !== CLIENT || p.get("client_secret") !== CLIENT_SECRET ||
            p.get("redirect_uri") !== CALLBACK) {
          return json(400, { error: "invalid_grant" });
        }
        codes.delete(code);
        const accessToken = "fixture-access-" + code;
        tokens.set(accessToken, grant.profile);
        return json(200, { access_token: accessToken, token_type: "Bearer", expires_in: 3600 });
      }
      if (request.method === "GET" && url.pathname === "/userinfo") {
        const profile = tokens.get((request.headers.authorization ?? "").replace(/^Bearer /, ""));
        return profile ? json(200, profile) : json(401, { error: "invalid_token" });
      }
      return json(404, { error: "not_found" });
    } catch {
      return json(500, { error: "fixture_error" });
    }
  });

  beforeAll(async () => {
    fixture = await createNativeD1Fixture();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing loopback address");
    providerOrigin = "http://127.0.0.1:" + address.port;
  }, 120_000);

  afterAll(async () => {
    try {
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      }
    } finally {
      await fixture?.dispose();
    }
  });

  const authFor = (enabled = false) => createAuth({
    betterAuth,
    database: fixture.db,
    secret: "fixture-secret-0123456789abcdef0123456789",
    baseURL: BASE,
    emailAndPassword: { enabled: true, sendResetPassword: async () => {} },
    emailVerification: { sendOnSignUp: false },
    rateLimit: { window: 60, max: 1000, customRules: {
      "/sign-up/email": { window: 60, max: 1000 },
    } },
    ...(enabled ? { account: { accountLinking: { enabled: true, disableImplicitLinking: true } } } : {}),
    plugins: [genericOAuth({ config: [{
      providerId: PROVIDER,
      clientId: CLIENT,
      clientSecret: CLIENT_SECRET,
      authorizationUrl: providerOrigin + "/authorize",
      tokenUrl: providerOrigin + "/token",
      userInfoUrl: providerOrigin + "/userinfo",
      scopes: ["email", "profile"],
      authentication: "post",
      pkce: true,
    }] })],
  });

  type Auth = ReturnType<typeof authFor>;
  const post = (auth: Auth, path: string, body: unknown, cookie = "") =>
    auth.handler(new Request(BASE + "/api/auth" + path, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }));
  const cookies = (response: Response) => response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  const signup = async (auth: Auth, email: string) => {
    const response = await post(auth, "/sign-up/email", { email, password: PASSWORD, name: "Fixture user" });
    expect(response.status).toBe(200);
    const cookie = cookies(response);
    expect(cookie).toBeTruthy();
    const session = await auth.getSession(new Request(BASE, { headers: { cookie } }));
    expect(session?.user.email).toBe(email);
    return { cookie, id: session!.user.id };
  };
  const start = async (auth: Auth, cookie: string, profile: Profile) => {
    const hint = randomUUID();
    profiles.set(hint, profile);
    const response = await post(auth, "/link-social", {
      provider: PROVIDER, callbackURL: SUCCESS, errorCallbackURL: ERROR,
      disableRedirect: true, loginHint: hint,
    }, cookie);
    expect(response.status).toBe(200);
    const stateCookie = cookies(response);
    expect(stateCookie).toBeTruthy();
    const { url } = await response.json() as { url: string };
    expect(new URL(url).origin).toBe(providerOrigin);
    expect(new URL(url).pathname).toBe("/authorize");
    // Never follow the redirect to the synthetic application host.
    const authorization = await fetch(url, { redirect: "manual" });
    expect(authorization.status).toBe(302);
    const callback = new URL(authorization.headers.get("location")!);
    expect(callback.origin + callback.pathname).toBe(CALLBACK);
    return { callback, stateCookie };
  };
  const finish = (auth: Auth, callback: URL, cookie: string, stateCookie = "") =>
    auth.handler(new Request(callback, { headers: { cookie: [cookie, stateCookie].filter(Boolean).join("; ") } }));
  const expectRejected = (response: Response) => {
    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    const location = new URL(response.headers.get("location")!, BASE);
    expect(location.searchParams.has("error")).toBe(true);
  };
  const linked = async (id: string) => fixture.db.prepare(
    'SELECT "userId", "accessToken" FROM "account" WHERE "providerId" = ? AND "accountId" = ?',
  ).bind(PROVIDER, id).first<{ userId: string; accessToken: string | null }>();
  const profile = (id: string, email: string, verified = true): Profile =>
    ({ id, email, email_verified: verified, name: "Fixture identity" });

  it("rejects explicit linking by default even with a verified matching provider email", async () => {
    const auth = authFor();
    const email = "oauth-disabled@example.com";
    const owner = await signup(auth, email);
    const flow = await start(auth, owner.cookie, profile("disabled", email));
    expectRejected(await finish(auth, flow.callback, owner.cookie, flow.stateCookie));
    expect(await linked("disabled")).toBeNull();
  });

  it("links only a matching verified identity after opt-in and encrypts the provider token", async () => {
    const auth = authFor(true);
    const email = "oauth-enabled@example.com";
    const owner = await signup(auth, email);
    const unauthenticated = await post(auth, "/link-social", { provider: PROVIDER });
    expect(unauthenticated.status).toBe(401);

    for (const identity of [
      profile("wrong-email", "other@example.com"),
      profile("unverified", email, false),
    ]) {
      const flow = await start(auth, owner.cookie, identity);
      expectRejected(await finish(auth, flow.callback, owner.cookie, flow.stateCookie));
      expect(await linked(identity.id)).toBeNull();
    }

    const flow = await start(auth, owner.cookie, profile("linked", email));
    const response = await finish(auth, flow.callback, owner.cookie, flow.stateCookie);
    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    expect(response.headers.get("location")).toBe(SUCCESS);
    const row = await linked("linked");
    expect(row?.userId).toBe(owner.id);
    expect(row?.accessToken).toBeTruthy();
    expect(row?.accessToken).not.toBe("fixture-access-" + flow.callback.searchParams.get("code"));

    // Even if the provider later reports a different user's email for the
    // same subject, an existing account must not be transferred.
    const otherEmail = "oauth-other@example.com";
    const other = await signup(auth, otherEmail);
    const collision = await start(auth, other.cookie, profile("linked", otherEmail));
    expectRejected(await finish(auth, collision.callback, other.cookie, collision.stateCookie));
    expect((await linked("linked"))?.userId).toBe(owner.id);
  });

  it("rejects missing state cookies and altered state before token exchange", async () => {
    const auth = authFor(true);
    const email = "oauth-state@example.com";
    const owner = await signup(auth, email);
    const missing = await start(auth, owner.cookie, profile("missing-cookie", email));
    const before = exchanges;
    expectRejected(await finish(auth, missing.callback, owner.cookie));
    expect(exchanges).toBe(before);
    expect(await linked("missing-cookie")).toBeNull();

    const altered = await start(auth, owner.cookie, profile("altered-state", email));
    altered.callback.searchParams.set("state", randomUUID());
    expectRejected(await finish(auth, altered.callback, owner.cookie, altered.stateCookie));
    expect(exchanges).toBe(before);
    expect(await linked("altered-state")).toBeNull();
  });
});
