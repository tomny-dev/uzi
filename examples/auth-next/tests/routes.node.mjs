import assert from "node:assert/strict";
import { describe, it } from "node:test";

// The fixture reads its configuration from the environment at import time,
// so the test environment must be in place before the first import.
const BASE_URL = "https://app.example.com";
process.env.AUTH_BASE_URL = BASE_URL;
process.env.AUTH_DB_PATH = ":memory:";
const FIXTURE_SECRET = ["ux-test", "secret", "value", "0123456789", "abcdef"].join("-");
process.env.AUTH_SECRET = FIXTURE_SECRET;

const { GET, POST } = await import("../app/api/auth/[...all]/route.ts");

const EMAIL = "fixture@example.com";
const PASSWORD = "fixture-password-123";

function request(method, path, init = {}) {
  const handler = method === "GET" ? GET : POST;
  return handler(
    new Request(BASE_URL + "/api/auth" + path, {
      method,
      headers: {
        "content-type": "application/json",
        origin: BASE_URL,
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

function cookieHeader(response) {
  const setCookies = response.headers.getSetCookie();
  assert.ok(setCookies.length > 0, "expected the auth response to set cookies");
  return setCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe("auth-next route handler", () => {
  it("signs a user up with secure session cookies", async () => {
    const signup = await request("POST", "/sign-up/email", {
      body: { email: EMAIL, password: PASSWORD, name: "Fixture" },
    });
    assert.equal(signup.status, 200);
    const cookies = signup.headers.getSetCookie();
    assert.ok(cookies.length > 0, "expected a session cookie");
    // https base URL: session cookies must be Secure and HttpOnly.
    for (const cookie of cookies) {
      assert.match(cookie, /Secure/i);
      assert.match(cookie, /HttpOnly/i);
    }
  });

  it("reads the session through get-session and rejects cross-origin calls", async () => {
    // Re-create a fresh session for this test so ordering stays explicit.
    const signup = await request("POST", "/sign-up/email", {
      body: { email: "reader@example.com", password: PASSWORD, name: "Reader" },
    });
    const cookie = cookieHeader(signup);

    const session = await request("GET", "/get-session", { headers: { cookie } });
    assert.equal(session.status, 200);
    const sessionJson = await session.json();
    assert.equal(sessionJson.user.email, "reader@example.com");

    const crossOrigin = await request("POST", "/sign-up/email", {
      body: { email: "evil@example.com", password: PASSWORD, name: "Evil" },
      headers: { origin: "https://evil.example.com" },
    });
    assert.equal(crossOrigin.status, 403);
  });

  it("rejects a wrong password and revokes the session on sign-out", async () => {
    const badLogin = await request("POST", "/sign-in/email", {
      body: { email: EMAIL, password: "wrong-password-456" },
    });
    assert.equal(badLogin.status, 401);

    const login = await request("POST", "/sign-in/email", {
      body: { email: EMAIL, password: PASSWORD },
    });
    assert.equal(login.status, 200);
    const cookie = cookieHeader(login);

    const session = await request("GET", "/get-session", { headers: { cookie } });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).user.email, EMAIL);

    const signout = await request("POST", "/sign-out", { body: {}, headers: { cookie } });
    assert.equal(signout.status, 200);

    // Database-backed sessions: the revoked session is gone immediately.
    const afterSignout = await request("GET", "/get-session", { headers: { cookie } });
    assert.equal(afterSignout.status, 200);
    assert.equal(await afterSignout.json(), null);
  });
});