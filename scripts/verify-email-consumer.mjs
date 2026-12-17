import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assistantUiPins } from "./assistant-ui-pins.mjs";
import { packConsumerArchive } from "./pack-consumer-archive.mjs";
import { runPnpmInstall } from "./run-pnpm-install.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const manifestAt = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const ui = manifestAt(root);
const consumer = mkdtempSync(join(tmpdir(), "uzi-email-consumer-"));
const run = (command, args) => execFileSync(command, args, { cwd: consumer, stdio: "inherit" });
const write = (file, contents) => writeFileSync(join(consumer, file), contents);

try {
  const packed = packConsumerArchive(root, consumer, ui, process.argv.slice(2));

  // A real consumer: the packed archive with nothing else but the React
  // peers. No Better Auth, no provider SDK, no workspace links: the email
  // subpath is an optional server-only module that must load and work with
  // no application dependencies of its own.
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
  await runPnpmInstall(["install", "--lockfile-only", "--ignore-scripts"], consumer);
  const lock = readFileSync(join(consumer, "pnpm-lock.yaml"), "utf8");
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  assert.doesNotMatch(lock, /@tomny-dev\/(?:cloudflare|ai|auth|email)(?:['":@/]|$)/m);
  assert.doesNotMatch(lock, /better-auth/);
  await runPnpmInstall(["install", "--frozen-lockfile"], consumer);

  // Representative SSR/server compatibility: a plain Node process with no
  // DOM and no document, exercising the full delivery, validation and
  // templating surface through the packed export.
  write(
    "e2e.mjs",
    `import assert from "node:assert/strict";
import {
  UziEmailConfigError,
  UziEmailDeliveryError,
  buildPasswordResetEmail,
  buildVerificationEmail,
  createAuthEmailCallbacks,
  createEmailTransport,
  escapeHtml,
  isSendEmailBinding,
  isValidEmailAddress,
  parseTrustedEmailUrl,
} from "@tomny-dev/uzi/email";

// Server-side rendering compatibility: this runs in a plain Node process.
assert.equal(typeof globalThis.document, "undefined");
assert.equal(typeof globalThis.window, "undefined");

const FROM = "noreply@example.com";
const BASE_URL = "https://app.example.com";

function createRecordingBinding() {
  const binding = {
    messages: [],
    rejectWith: undefined,
    async send(message) {
      if (binding.rejectWith !== undefined) throw binding.rejectWith;
      binding.messages.push({ ...message });
      return { messageId: String(binding.messages.length) };
    },
  };
  return binding;
}

// Binding surface guard.
assert.equal(isSendEmailBinding({ send: async () => ({ messageId: "x" }) }), true);
assert.equal(isSendEmailBinding(null), false);
assert.equal(isSendEmailBinding({}), false);

// Sender and address validation matrix.
assert.equal(isValidEmailAddress("user@example.com"), true);
assert.equal(isValidEmailAddress("Name <noreply@example.com>"), false);
assert.equal(isValidEmailAddress("a@example.com, b@example.com"), false);
assert.equal(isValidEmailAddress("not a valid sender"), false);

// Trusted URL rules; the link carries tokens, so errors stay token-free.
assert.equal(parseTrustedEmailUrl(BASE_URL + "/verify?token=a").protocol, "https:");
assert.throws(() => parseTrustedEmailUrl("javascript:alert(1)"), UziEmailConfigError);
assert.throws(() => parseTrustedEmailUrl("http://app.example.com/"), UziEmailConfigError);
assert.throws(
  () => parseTrustedEmailUrl("http://localhost:3000/"),
  (error) => error instanceof UziEmailConfigError && !error.message.includes("localhost"),
);

// Missing binding fails closed with the typed configuration error.
assert.throws(
  () => createEmailTransport({ binding: undefined, bindingName: "EMAIL", from: FROM }),
  (error) => error instanceof UziEmailConfigError && error.message.includes("EMAIL"),
);
// An invalid sender fails closed too.
assert.throws(
  () => createEmailTransport({ binding: createRecordingBinding(), from: "bad sender" }),
  UziEmailConfigError,
);

// Successful delivery through the auth callback helpers with the bundled
// templates: one verification and one recovery message, correctly addressed
// and templated, with escaped HTML and a raw-text link alternative.
const binding = createRecordingBinding();
const transport = createEmailTransport({ binding, bindingName: "EMAIL", from: FROM });
assert.equal(transport.from, FROM);
const callbacks = createAuthEmailCallbacks(transport, {
  branding: { appName: "Example <App>", supportUrl: "https://support.example.com" },
});
const verifyUrl = BASE_URL + "/api/auth/verify-email?token=abc123&next=%2Fhome";
await callbacks.sendVerificationEmail({ user: { email: "user@example.com", name: "User" }, url: verifyUrl });
const resetUrl = BASE_URL + "/api/auth/reset-password?token=xyz789";
await callbacks.sendResetPassword({ user: { email: "user@example.com" }, url: resetUrl });
assert.equal(binding.messages.length, 2);
const [verification, recovery] = binding.messages;
assert.equal(verification.to, "user@example.com");
assert.equal(verification.from, FROM);
assert.equal(verification.subject, "Verify your Example <App> email address");
assert.ok(verification.text.includes(verifyUrl), "plain text carries the raw link");
assert.ok(verification.html.includes("token=abc123&amp;next=%2Fhome"), "HTML escapes the link");
assert.ok(!verification.html.includes("<script>"), "no unescaped markup from branding");
assert.ok(verification.text.includes("Example <App>"));
assert.ok(verification.html.includes("https://support.example.com"));
assert.equal(recovery.to, "user@example.com");
assert.equal(recovery.from, FROM);
assert.equal(recovery.subject, "Reset your Example <App> password");
assert.ok(recovery.text.includes(resetUrl));
assert.ok(recovery.html.includes("Reset password"));

// A rejected delivery surfaces the typed delivery error, attempts exactly
// once (no automatic retry, no duplicate) and never claims delivery.
const rejecting = createRecordingBinding();
let attempts = 0;
const originalSend = rejecting.send.bind(rejecting);
rejecting.send = async (message) => {
  attempts += 1;
  return originalSend(message);
};
rejecting.rejectWith = Object.assign(new Error("rejected for user@example.com"), {
  code: "E_TEST_REJECTED",
});
const rejectedTransport = createEmailTransport({ binding: rejecting, from: FROM });
await assert.rejects(
  () => rejectedTransport.send({ to: "user@example.com", subject: "Hello", text: "Body" }),
  (error) =>
    error instanceof UziEmailDeliveryError &&
    error.code === "E_TEST_REJECTED" &&
    !error.message.includes("user@example.com"),
);
assert.equal(attempts, 1, "exactly one delivery attempt per send");
assert.equal(rejecting.messages.length, 0, "a rejected send is never recorded as delivered");

// Bounded inputs and header-injection rejection stay enforced at the edge.
const bounded = createRecordingBinding();
const boundedTransport = createEmailTransport({ binding: bounded, from: FROM });
await assert.rejects(
  () => boundedTransport.send({ to: "user@example.com", subject: "a".repeat(257), text: "Body" }),
  UziEmailConfigError,
);
await assert.rejects(
  () => boundedTransport.send({ to: "user@example.com", subject: "x\\r\\nBcc: evil@example.com", text: "Body" }),
  UziEmailConfigError,
);
await assert.rejects(
  () => boundedTransport.send({ to: "user@example.com", subject: "Hello" }),
  UziEmailConfigError,
);
assert.equal(bounded.messages.length, 0);

// Standalone templates render for non-auth mail with the same guarantees.
const standalone = buildVerificationEmail({
  branding: { appName: "Example" },
  url: BASE_URL + "/welcome?token=t",
});
assert.equal(standalone.subject, "Verify your Example email address");
assert.equal(escapeHtml("<b>&</b>"), "&lt;b&gt;&amp;&lt;/b&gt;");

// Optional trusted-origin allowlist: exact origins (port significant), and
// a foreign HTTPS origin is rejected like any other unsafe link.
assert.throws(
  () =>
    buildVerificationEmail({
      branding: { appName: "Example" },
      url: "https://evil.example.com/welcome?token=t",
      trustedOrigins: ["https://app.example.com"],
    }),
  UziEmailConfigError,
);
const ported = buildVerificationEmail({
  branding: { appName: "Example" },
  url: "https://app.example.com:8443/welcome?token=t",
  trustedOrigins: ["https://app.example.com:8443"],
});
assert.ok(ported.text.includes("https://app.example.com:8443/welcome?token=t"));
assert.throws(
  () =>
    buildVerificationEmail({
      branding: { appName: "Example" },
      url: "https://app.example.com:9443/welcome?token=t",
      trustedOrigins: ["https://app.example.com:8443"],
    }),
  UziEmailConfigError,
);
// The loopback opt-in applies to support links exactly as to action links.
const supportLocal = buildVerificationEmail({
  branding: { appName: "Example", supportUrl: "http://localhost:3000/support" },
  url: "http://localhost:3000/welcome?token=t",
  allowInsecureLoopback: true,
});
assert.ok(supportLocal.html.includes("http://localhost:3000/support"));
assert.throws(
  () =>
    buildVerificationEmail({
      branding: { appName: "Example", supportUrl: "http://localhost:3000/support" },
      url: BASE_URL + "/welcome?token=t",
    }),
  UziEmailConfigError,
);

console.log("Packed email consumer passed end-to-end in a plain Node server context.");
`,
  );
  run(process.execPath, ["e2e.mjs"]);
  console.log("Verified the packed Uzi archive as a real transactional-email consumer.");
} finally {
  rmSync(consumer, { recursive: true, force: true });
}