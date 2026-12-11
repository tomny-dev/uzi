// @vitest-environment node
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";
import { createNativeEmailFixture, type NativeEmailFixture } from "./helpers/miniflare-email.js";

const BASE_URL = "https://app.example.com";
const VERIFY_URL = BASE_URL + "/api/auth/verify-email?token=fixture-token";
const RESET_URL = BASE_URL + "/api/auth/reset-password?token=fixture-token";
const SENDER = "sender@example.com";

interface FixtureRecord {
  kind: string;
  ok: boolean;
  errorName?: string;
  failureReason?: string;
  transportCalls: number;
  message?: { to: string; from: string; subject: string; text: string; html: string };
}

describe("the shipped module runs inside a real Worker with the native Email Sending binding", () => {
  let bundleDir: string;
  let open: NativeEmailFixture;
  let restricted: NativeEmailFixture;
  let unbound: NativeEmailFixture;
  let invalidSender: NativeEmailFixture;

  beforeAll(async () => {
    // Bundle under the package's node_modules cache: workerd rejects script
    // paths that escape the runtime starting directory with ".." segments, so
    // the bundle must stay below the current working directory.
    bundleDir = join(import.meta.dirname, "..", "node_modules", ".cache", "uzi-email-worker");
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
    const script = join(bundleDir, "email-worker.mjs");
    const senderBindings = { SENDER };
    [open, restricted, unbound, invalidSender] = await Promise.all([
      createNativeEmailFixture(script, {
        allowedSenderAddresses: [SENDER],
        bindings: senderBindings,
      }),
      createNativeEmailFixture(script, {
        allowedSenderAddresses: [SENDER],
        destinationAddress: "verified-only@example.com",
        bindings: senderBindings,
      }),
      createNativeEmailFixture(script, {
        withBinding: false,
        bindings: senderBindings,
      }),
      createNativeEmailFixture(script, {
        allowedSenderAddresses: ["other@example.com"],
        bindings: { SENDER: "not an email" },
      }),
    ]);
  }, 180_000);

  afterAll(async () => {
    await Promise.allSettled([open?.dispose(), restricted?.dispose(), unbound?.dispose(), invalidSender?.dispose()]);
    if (bundleDir) await rm(bundleDir, { recursive: true, force: true });
  });

  async function action(
    fixture: NativeEmailFixture,
    path: string,
    body: Record<string, string>,
  ): Promise<FixtureRecord> {
    await fixture.mf.dispatchFetch(BASE_URL + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await fixture.mf.dispatchFetch(BASE_URL + "/fixture/records");
    const parsed = (await res.json()) as { records: FixtureRecord[] };
    expect(parsed.records).toHaveLength(1);
    return parsed.records[0]!;
  }

  it("delivers a verification email through the native binding", async () => {
    const record = await action(open, "/fixture/verification", {
      to: "user@example.com",
      url: VERIFY_URL,
      name: "User",
    });
    expect(record.ok).toBe(true);
    expect(record.errorName).toBeUndefined();
    expect(record.transportCalls).toBe(1);
    expect(record.message!.to).toBe("user@example.com");
    expect(record.message!.from).toBe(SENDER);
    expect(record.message!.subject).toContain("Fixture App");
    expect(record.message!.text).toContain(VERIFY_URL);
    expect(record.message!.html).toContain(VERIFY_URL);
  });

  it("delivers a password-reset email through the native binding", async () => {
    const record = await action(open, "/fixture/reset", {
      to: "user@example.com",
      url: RESET_URL,
    });
    expect(record.ok).toBe(true);
    expect(record.transportCalls).toBe(1);
    expect(record.message!.subject).toContain("reset");
  });

  it("escapes hostile display names in the message the binding receives", async () => {
    const record = await action(open, "/fixture/verification", {
      to: "user@example.com",
      url: VERIFY_URL,
      name: '<script>alert("xss")</script>',
    });
    expect(record.ok).toBe(true);
    expect(record.message!.html).not.toContain("<script>");
    expect(record.message!.html).toContain("&lt;script&gt;");
    expect(record.message!.text).toContain("<script>");
  });

  it("surfaces a missing binding as a typed failure without touching delivery", async () => {
    const record = await action(unbound, "/fixture/verification", {
      to: "user@example.com",
      url: VERIFY_URL,
    });
    expect(record.ok).toBe(false);
    expect(record.errorName).toBe("MissingEmailBindingError");
    expect(record.transportCalls).toBe(0);
    expect(record.message).toBeUndefined();
  });

  it("surfaces a binding destination rejection as a typed failure, never delivery", async () => {
    const rejected = await action(restricted, "/fixture/verification", {
      to: "other@example.com",
      url: VERIFY_URL,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.errorName).toBe("UziEmailSendError");
    expect(rejected.failureReason).toBe("not_allowed");
    // One attempt, no automatic duplicate.
    expect(rejected.transportCalls).toBe(1);

    const allowed = await action(restricted, "/fixture/verification", {
      to: "verified-only@example.com",
      url: VERIFY_URL,
    });
    expect(allowed.ok).toBe(true);
    expect(allowed.transportCalls).toBe(1);
  });

  it("surfaces an invalid sender as a configuration failure before delivery", async () => {
    const record = await action(invalidSender, "/fixture/verification", {
      to: "user@example.com",
      url: VERIFY_URL,
    });
    expect(record.ok).toBe(false);
    expect(record.errorName).toBe("UziEmailConfigError");
    expect(record.transportCalls).toBe(0);
    expect(record.message).toBeUndefined();
  });
});