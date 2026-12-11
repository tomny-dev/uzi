import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const repositoryRoot = new URL("../", import.meta.url);
const clientEntries = ["dist/index.js", "dist/index.cjs"];
const serverSafeEntries = [
  "dist/server.js",
  "dist/server.cjs",
  "dist/utils.js",
  "dist/utils.cjs",
];
const clientDirective = /^["']use client["'];/;

for (const relativePath of clientEntries) {
  const source = await readFile(new URL(relativePath, repositoryRoot), "utf8");

  if (!clientDirective.test(source.trimStart())) {
    throw new Error(`${relativePath} must begin with a "use client" directive`);
  }
}

for (const relativePath of serverSafeEntries) {
  const source = await readFile(new URL(relativePath, repositoryRoot), "utf8");

  if (clientDirective.test(source.trimStart())) {
    throw new Error(`${relativePath} must remain server-safe`);
  }
}

const require = createRequire(import.meta.url);
const esmUtils = await import("@tomny-dev/uzi/utils");
const cjsUtils = require("@tomny-dev/uzi/utils");

for (const [format, utils] of [["ESM", esmUtils], ["CommonJS", cjsUtils]]) {
  if (utils.cx("server", false, "safe") !== "server safe") {
    throw new Error(`${format} @tomny-dev/uzi/utils export is invalid`);
  }
}

const cloudflare = await import("@tomny-dev/uzi/cloudflare");
const ai = await import("@tomny-dev/uzi/ai");
// The auth subpath ships no runtime dependency on Better Auth: it loads with
// the injected factory design and needs nothing installed.
const auth = await import("@tomny-dev/uzi/auth");
// The email subpath ships no runtime dependency and no provider SDK: it
// loads with the injected-binding design and needs nothing installed.
const email = await import("@tomny-dev/uzi/email");
for (const [name, value] of [
  ["requireD1", cloudflare.requireD1],
  ["apiError", cloudflare.apiError],
  ["readBoundedJson", cloudflare.readBoundedJson],
  ["isSameOrigin", cloudflare.isSameOrigin],
  ["createLiteLLMProvider", ai.createLiteLLMProvider],
  ["normalizeLiteLLMBaseUrl", ai.normalizeLiteLLMBaseUrl],
  ["createHarnessAgent", ai.createHarnessAgent],
  ["createEvidenceRegistry", ai.createEvidenceRegistry],
  ["createAuth", auth.createAuth],
  ["buildUziAuthOptions", auth.buildUziAuthOptions],
  ["getSession", auth.getSession],
  ["requireSession", auth.requireSession],
  ["UziAuthConfigError", auth.UziAuthConfigError],
  ["UziAuthRequiredError", auth.UziAuthRequiredError],
  ["createUziEmailSender", email.createUziEmailSender],
  ["requireSendEmailBinding", email.requireSendEmailBinding],
  ["isSendEmailBinding", email.isSendEmailBinding],
  ["parseEmailSender", email.parseEmailSender],
  ["assertTrustedEmailUrl", email.assertTrustedEmailUrl],
  ["renderVerificationEmail", email.renderVerificationEmail],
  ["renderPasswordResetEmail", email.renderPasswordResetEmail],
  ["createVerificationEmailCallback", email.createVerificationEmailCallback],
  ["createPasswordResetEmailCallback", email.createPasswordResetEmailCallback],
  ["UziEmailConfigError", email.UziEmailConfigError],
  ["UziEmailDeliveryError", email.UziEmailDeliveryError],
]) {
  if (typeof value !== "function") throw new Error("Missing platform export: " + name);
}
console.log("Verified client and server package boundaries and platform exports.");
