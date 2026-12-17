import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assistantUiPins } from "./assistant-ui-pins.mjs";
import { packConsumerArchive } from "./pack-consumer-archive.mjs";
import { runPnpmInstall } from "./run-pnpm-install.mjs";

// The verified Better Auth version the module is pinned and tested against.
const BETTER_AUTH_VERSION = "1.7.30";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const manifestAt = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ui = manifestAt(root);
const consumer = mkdtempSync(join(tmpdir(), "uzi-auth-consumer-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  const packed = packConsumerArchive(root, consumer, ui, process.argv.slice(2));

  // A real consumer: the packed archive plus the pinned Better Auth install
  // the application injects. No workspace links, no Uzi-internal packages.
  write(
    "package.json",
    JSON.stringify(
      {
        private: true,
        type: "module",
        packageManager: ui.packageManager,
        pnpm: { overrides: { ...assistantUiPins } },
        dependencies: {
          [ui.name]: "file:./" + packed.filename,
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          "better-auth": BETTER_AUTH_VERSION,
        },
      },
      null,
      2,
    ) + "\n",
  );
  await runPnpmInstall(["install", "--lockfile-only", "--ignore-scripts"], consumer);
  const lock = readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  assert.doesNotMatch(lock, /@tomny-dev\/(?:cloudflare|ai|auth)(?:['":@/]|$)/m);
  await runPnpmInstall(["install", "--frozen-lockfile"], consumer);
  assert.equal(
    manifestAt(join(consumer, "node_modules", "better-auth")).version,
    BETTER_AUTH_VERSION,
    "The consumer must run the verified Better Auth version",
  );

  // End-to-end through the packed archive with the real library: signup,
  // secure cookies, verification callback, session reads, requireSession,
  // cross-origin CSRF rejection, sign-out revocation and password recovery.
  write(
    "e2e.mjs",
    `import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import {
  buildUziAuthOptions,
  createAuth,
  requireSession,
} from "@tomny-dev/uzi/auth";

const BASE_URL = "https://app.example.com";
const db = new DatabaseSync(":memory:");
const captured = { verification: [], reset: [] };
const config = {
  betterAuth,
  database: db,
  secret: "packed-consumer-secret-0123456789abcdef",
  baseURL: BASE_URL,
  rateLimit: {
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
const { runMigrations } = await getMigrations(buildUziAuthOptions(config), {
  throwOnUnsafe: false,
});
await runMigrations();
const auth = createAuth(config);
const headers = { "content-type": "application/json", origin: BASE_URL };
const post = (path, body, extra = {}) =>
  auth.handler(
    new Request(BASE_URL + "/api/auth" + path, {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    }),
  );

// Signup issues Secure, HttpOnly session cookies and fires the app callback.
const signup = await post("/sign-up/email", {
  email: "packed@example.com",
  password: "Testpassword123!",
  name: "Packed",
});
assert.equal(signup.status, 200);
const cookies = signup.headers.getSetCookie();
assert.ok(cookies.length > 0, "signup must set a session cookie");
for (const cookie of cookies) {
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /HttpOnly/i);
}
assert.equal(captured.verification.length, 1);
assert.equal(captured.verification[0].to, "packed@example.com");

// The verification link completes through the mounted handler.
const verified = await auth.handler(new Request(captured.verification[0].url));
assert.ok(verified.status >= 300, "verification should redirect to the callback");

// Sign in, read the session and enforce requireSession.
const signin = await post("/sign-in/email", {
  email: "packed@example.com",
  password: "Testpassword123!",
});
assert.equal(signin.status, 200);
const cookie = signin.headers.getSetCookie()[0].split(";")[0];
const session = await auth.getSession(
  new Request(BASE_URL + "/", { headers: { cookie } }),
);
assert.equal(session.user.email, "packed@example.com");
assert.equal(session.user.emailVerified, true);
await assert.rejects(
  () => requireSession(auth.auth, new Request(BASE_URL + "/", { headers: {} })),
  /Authentication is required/,
);

// Cross-origin state change is rejected (CSRF protection).
const crossOrigin = await post(
  "/sign-in/email",
  { email: "packed@example.com", password: "Testpassword123!" },
  { origin: "https://evil.example.com" },
);
assert.equal(crossOrigin.status, 403);

// Sign-out revokes the session server-side.
const signout = await post("/sign-out", {}, { cookie });
assert.equal(signout.status, 200);
assert.equal(
  await auth.getSession(new Request(BASE_URL + "/", { headers: { cookie } })),
  null,
);

// Recovery completes and revokes prior sessions; the old password dies.
await post("/sign-in/email", {
  email: "packed@example.com",
  password: "Testpassword123!",
});
const resetRequest = await post("/request-password-reset", {
  email: "packed@example.com",
});
assert.equal(resetRequest.status, 200);
const reset = await post("/reset-password", {
  token: captured.reset.at(-1).token,
  newPassword: "NewTestpassword123!",
});
assert.equal(reset.status, 200);
const oldPassword = await post("/sign-in/email", {
  email: "packed@example.com",
  password: "Testpassword123!",
});
assert.equal(oldPassword.status, 401);
const newPassword = await post("/sign-in/email", {
  email: "packed@example.com",
  password: "NewTestpassword123!",
});
assert.equal(newPassword.status, 200);

console.log("Packed auth consumer passed end-to-end with better-auth " + "${BETTER_AUTH_VERSION}" + ".");
`,
  );
  run(process.execPath, ["e2e.mjs"]);
  console.log("Verified the packed Uzi archive as a real auth consumer.");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}