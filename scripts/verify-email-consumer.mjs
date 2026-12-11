import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assistantUiPins } from "./assistant-ui-pins.mjs";
import { packConsumerArchive } from "./pack-consumer-archive.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const manifestAt = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ui = manifestAt(root);
const consumer = mkdtempSync(join(tmpdir(), "uzi-email-consumer-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  const packed = packConsumerArchive(root, consumer, ui, process.argv.slice(2));

  // A real consumer: the packed archive alone. The email module must need no
  // provider SDK, no Better Auth and no other Uzi-internal package.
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
        },
      },
      null,
      2,
    ) + "\n",
  );
  run("pnpm", ["install", "--lockfile-only", "--ignore-scripts"]);
  const lock = readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  assert.doesNotMatch(lock, /@tomny-dev\/(?:cloudflare|ai|auth|email)(?:['":@/]|$)/m);
  run("pnpm", ["install", "--frozen-lockfile"]);

  // Representative server/SSR compatibility: plain Node with no DOM, no
  // workerd and no delivery service. Every guarantee is exercised through
  // the packed archive's public subpath.
  write(
    "e2e.mjs",
    `import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  createPasswordResetEmailCallback,
  createUziEmailSender,
  createVerificationEmailCallback,
  MissingEmailBindingError,
  requireEmailBinding,
  renderPasswordResetEmail,
  renderVerificationEmail,
  UziEmailConfigError,
  UziEmailSendError,
} from "@tomny-dev/uzi/email";

const require = createRequire(import.meta.url);
// Server-only module: no UI peer, no provider SDK and no auth library is a
// dependency of the delivery surface.
assert.throws(() => require.resolve("better-auth"), { code: "MODULE_NOT_FOUND" });
assert.equal(typeof globalThis.document, "undefined");

const FROM = "noreply@example.com";
const VERIFY_URL = "https://app.example.com/api/auth/verify-email?token=packed-token";

// Template rendering is pure server-side string composition (SSR-safe).
const rendered = renderVerificationEmail({ url: VERIFY_URL, name: '<script>alert("x")</script>' });
assert.ok(rendered.text.includes(VERIFY_URL));
assert.ok(rendered.html.includes("&lt;script&gt;"));
assert.ok(!rendered.html.includes("<script>"));
assert.ok(renderPasswordResetEmail({ url: VERIFY_URL }).text.includes(VERIFY_URL));

// Typed binding lookup mirrors the application's requireD1-style flow.
assert.throws(() => requireEmailBinding({}, "EMAIL_SENDING"), MissingEmailBindingError);
assert.doesNotThrow(() => requireEmailBinding({ EMAIL_SENDING: { send: async () => ({}) } }, "EMAIL_SENDING"));

let calls = 0;
let rejection = null;
const transport = {
  async send(message) {
    calls += 1;
    assert.equal(message.from, FROM);
    assert.equal(message.to, "user@example.com");
    if (rejection) throw new Error("email to user@example.com not allowed");
    return { messageId: "packed" };
  },
};
const sender = createUziEmailSender({ transport, from: FROM, bindingName: "EMAIL_SENDING", branding: { appName: "Packed" } });

// Successful delivery reports acceptance and sends exactly once.
assert.deepEqual(await sender.sendVerificationEmail({ to: "user@example.com", url: VERIFY_URL }), { delivered: true });
assert.equal(calls, 1);

// A rejected send surfaces the typed failure and never claims delivery or
// retries.
rejection = true;
await assert.rejects(
  () => sender.sendPasswordResetEmail({ to: "user@example.com", url: VERIFY_URL }),
  (error) => error instanceof UziEmailSendError && error.reason === "not_allowed",
);
assert.equal(calls, 2);

// Callback helpers preserve Better Auth's call contract and propagate typed
// failures to the library.
const callback = createVerificationEmailCallback(sender);
await assert.rejects(() => callback({ user: { email: "user@example.com" }, url: VERIFY_URL }), UziEmailSendError);
assert.equal(calls, 3);

// Sender and URL policy fail closed before any delivery attempt.
const before = calls;
assert.throws(() => createUziEmailSender({ transport, from: "not-an-email" }), UziEmailConfigError);
await assert.rejects(
  () => sender.sendVerificationEmail({ to: "user@example.com", url: "http://app.example.com/verify" }),
  UziEmailConfigError,
);
assert.equal(calls, before);

// The verification URL is validated and escaped inside the message.
rejection = null;
await sender.sendVerificationEmail({ to: "user@example.com", url: 'https://app.example.com/v?a=1"onmouseover="x' });
assert.equal(calls, before + 1);

console.log("Packed email consumer passed end-to-end in a plain Node server context.");
`,
  );
  run(process.execPath, ["e2e.mjs"]);
  console.log("Verified the packed Uzi archive as a real transactional-email consumer.");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}