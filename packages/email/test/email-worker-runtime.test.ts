// @vitest-environment node
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";
import {
  FIXTURE_BRAND,
  FIXTURE_SENDER,
  createNativeEmailFixture,
  type EmailFixture,
} from "./helpers/miniflare-email.js";

const HOSTILE_BRAND = { appName: "Evil <script>alert(1)</script> & \"Co\"" };

/**
 * The shipped email module inside a real Worker with the native Cloudflare
 * Email Sending binding: successful delivery is captured by Miniflare, and
 * missing binding, rejected delivery and invalid sender each surface a
 * typed failure instead of a delivery claim.
 */
describe("the shipped email module delivers through native workerd with the real binding", () => {
  let bundleDir: string;
  let scriptPath: string;

  beforeAll(async () => {
    // Bundle under the package's node_modules cache: workerd rejects script
    // paths that escape the runtime starting directory with ".." segments,
    // so the bundle must stay below the current working directory.
    bundleDir = join(import.meta.dirname, "..", "node_modules", ".uzi-email-test");
    await rm(bundleDir, { recursive: true, force: true });
    await build({
      absWorkingDir: join(import.meta.dirname, ".."),
      entryPoints: ["test/fixtures/email-worker.ts"],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2024",
      outfile: join(bundleDir, "email-worker.mjs"),
      logLevel: "silent",
    });
    scriptPath = join(bundleDir, "email-worker.mjs");
  }, 180_000);

  afterAll(async () => {
    if (bundleDir) await rm(bundleDir, { recursive: true, force: true });
  });

  const sendTo = (fixture: EmailFixture, to = "user@example.com") =>
    fixture.mf.dispatchFetch("https://worker.local/send", {
      method: "POST",
      body: JSON.stringify({ to }),
    });

  it("delivers a verification email through the native binding and captures it", async () => {
    const fixture = await createNativeEmailFixture({
      scriptPath,
      allowedSenderAddresses: [FIXTURE_SENDER],
    });
    try {
      const res = await sendTo(fixture);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; messageId?: string };
      expect(body.ok).toBe(true);
      expect(typeof body.messageId).toBe("string");
      expect(body.messageId).not.toBe("");

      const captured = await fixture.readCapturedEmail();
      expect(captured.subject).toBe("Verify your Uzi Fixture email address");
      expect(captured.text).toContain("Verify your Uzi Fixture email address");
      expect(captured.text).toContain("https://app.example.com/verify-email?token=fixture-token");
      expect(captured.from).toContain("noreply@uzi-email.test");
      expect(captured.to.join(",")).toContain("user@example.com");
      expect(captured.html).toContain("href=\"https://app.example.com/verify-email?token=fixture-token\"");
    } finally {
      await fixture.dispose();
    }
  });

  it("captures escaped HTML for hostile branding instead of injecting markup", async () => {
    const fixture = await createNativeEmailFixture({
      scriptPath,
      allowedSenderAddresses: [FIXTURE_SENDER],
      bindings: { BRAND: JSON.stringify(HOSTILE_BRAND) },
    });
    try {
      const res = await sendTo(fixture);
      expect(res.status).toBe(200);
      const captured = await fixture.readCapturedEmail();
      expect(captured.html).not.toContain("<script>");
      expect(captured.html).toContain("&lt;script&gt;");
      expect(captured.html).toContain("&quot;Co&quot;");
      expect(captured.text).toContain("Evil <script>alert(1)</script> & \"Co\"");
    } finally {
      await fixture.dispose();
    }
  });

  it("fails closed with a typed configuration error when the binding is missing", async () => {
    const fixture = await createNativeEmailFixture({ scriptPath });
    try {
      const res = await sendTo(fixture);
      expect(res.status).toBe(500);
      const body = (await res.json()) as { ok: boolean; error?: { name?: string } };
      expect(body.ok).toBe(false);
      expect(body.error?.name).toBe("UziEmailConfigError");
    } finally {
      await fixture.dispose();
    }
  });

  it("surfaces a rejected delivery as a typed failure, never as delivery", async () => {
    // The binding allowlists a different sender than the app configures:
    // the native binding rejects the send and the module must not claim it.
    const fixture = await createNativeEmailFixture({
      scriptPath,
      allowedSenderAddresses: ["noreply@other.test"],
    });
    try {
      const res = await sendTo(fixture);
      expect(res.status).toBe(502);
      const body = (await res.json()) as { ok: boolean; error?: { name?: string } };
      expect(body.ok).toBe(false);
      expect(body.error?.name).toBe("UziEmailDeliveryError");
    } finally {
      await fixture.dispose();
    }
  });

  it("fails closed with a typed configuration error for an invalid sender", async () => {
    const fixture = await createNativeEmailFixture({
      scriptPath,
      allowedSenderAddresses: [FIXTURE_SENDER],
      bindings: { FROM: "Uzi <noreply@uzi-email.test>" },
    });
    try {
      const res = await sendTo(fixture);
      expect(res.status).toBe(500);
      const body = (await res.json()) as { ok: boolean; error?: { name?: string } };
      expect(body.ok).toBe(false);
      expect(body.error?.name).toBe("UziEmailConfigError");
    } finally {
      await fixture.dispose();
    }
  });
});