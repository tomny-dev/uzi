import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assistantUiPins } from "./assistant-ui-pins.mjs";
import { packConsumerArchive } from "./pack-consumer-archive.mjs";

// The email subpath ships no runtime dependency and no provider SDK: the
// packed consumer installs nothing else and drives the whole delivery flow
// with an injected test transport. This is also the representative server-side
// (SSR-compatible) load check: the module runs under plain Node ESM with no
// DOM, no bundler and no Worker runtime.
const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const ui = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const consumer = mkdtempSync(join(tmpdir(), "uzi-email-consumer-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  const packed = packConsumerArchive(root, consumer, ui, process.argv.slice(2));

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

  write(
    "e2e.mjs",
    `import assert from "node:assert/strict";
import {
  UziEmailConfigError,
  UziEmailDeliveryError,
  createPasswordResetEmailCallback,
  createUziEmailSender,
  createVerificationEmailCallback,
  escapeHtml,
  isSendEmailBinding,
  parseEmailSender,
  renderPasswordResetEmail,
  renderVerificationEmail,
  requireSendEmailBinding,
} from "@tomny-dev/uzi/email";

const TRUSTED = ["https://app.example.com"];
const VERIFY_URL = "https://app.example.com/verify-email?token=packed-token";

// The dependency-free export surface loads with nothing installed.
for (const [name, value] of [
  ["createUziEmailSender", createUziEmailSender],
  ["requireSendEmailBinding", requireSendEmailBinding],
  ["isSendEmailBinding", isSendEmailBinding],
  ["parseEmailSender", parseEmailSender],
  ["renderVerificationEmail", renderVerificationEmail],
  ["renderPasswordResetEmail", renderPasswordResetEmail],
  ["createVerificationEmailCallback", createVerificationEmailCallback],
  ["createPasswordResetEmailCallback", createPasswordResetEmailCallback],
  ["escapeHtml", escapeHtml],
  ["UziEmailConfigError", UziEmailConfigError],
  ["UziEmailDeliveryError", UziEmailDeliveryError],
]) {
  assert.equal(typeof value, "function", name + " must be exported");
}

// Sender validation: bare addresses only, errors never echo the address.
assert.equal(parseEmailSender("noreply@example.com", "from"), "noreply@example.com");
assert.throws(() => parseEmailSender("Uzi <noreply@example.com>", "from"), UziEmailConfigError);

// Trusted links: untrusted origins and relative URLs are rejected without
// echoing the token-bearing link.
assert.throws(
  () => renderVerificationEmail({ url: "https://evil.example.com/v?token=SECRET", branding: { appName: "App" }, trustedOrigins: TRUSTED }),
  (error) => error instanceof UziEmailConfigError && !error.message.includes("SECRET"),
);

// Template escaping: hostile branding never injects markup.
const escaped = renderVerificationEmail({
  url: VERIFY_URL,
  branding: { appName: 'Evil <script>alert(1)</script> & "Co"' },
  trustedOrigins: TRUSTED,
});
assert.ok(!escaped.html.includes("<script>"));
assert.ok(escaped.html.includes("&lt;script&gt;"));

// Delivery through an injected transport: success confirms one message id,
// a rejection is a typed failure, and a missing binding is a typed
// configuration failure. No send ever retries or duplicates.
const sent = [];
const binding = {
  async send(message) {
    sent.push(message);
    return { messageId: "<packed-1@uzi.test>" };
  },
};
const sender = createUziEmailSender({ binding, from: "noreply@example.com" });
const verify = createVerificationEmailCallback({ sender, branding: { appName: "Packed App" }, trustedOrigins: TRUSTED });
await verify({ user: { email: "packed@example.com" }, url: VERIFY_URL });
assert.equal(sent.length, 1);
assert.equal(sent[0].to, "packed@example.com");
assert.equal(sent[0].from, "noreply@example.com");
assert.ok(sent[0].text.includes(VERIFY_URL));

const reset = createPasswordResetEmailCallback({ sender, branding: { appName: "Packed App" }, trustedOrigins: TRUSTED });
await reset({ user: { email: "packed@example.com" }, url: "https://app.example.com/reset?token=r" });
assert.equal(sent.length, 2);

const rejecting = createUziEmailSender({
  binding: { async send() { throw Object.assign(new Error("nope"), { code: "TEST_REJECT" }); } },
  from: "noreply@example.com",
});
await assert.rejects(() => rejecting.send({ to: "packed@example.com", subject: "s", text: "t" }), (error) => {
  assert.ok(error instanceof UziEmailDeliveryError);
  assert.equal(error.code, "TEST_REJECT");
  assert.ok(!error.message.includes("packed@example.com"));
  return true;
});
assert.throws(() => requireSendEmailBinding({}, "EMAIL"), UziEmailConfigError);

console.log("Packed email consumer passed with an injected transport and no other dependencies.");
`,
  );
  run(process.execPath, ["e2e.mjs"]);
  console.log("Verified the packed Uzi archive as a real transactional-email consumer.");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}