// @vitest-environment node
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  disposeCapture,
  readCaptured,
  settleCaptures,
  snapshotCaptured,
  waitForNewCaptured,
} from "./helpers/email-capture.js";

const BASE_URL = "https://fixture.example.com";
const SENDER = "noreply@fixture.test";
const APP_NAME = "Fixture App";

/**
 * Native isolated Workers coverage for the shipped email module: the fixture
 * worker runs in real workerd through Miniflare with the simulated `send_email`
 * binding, and captures are read back from the binding simulation's isolated
 * files. No real email is ever sent from any test.
 */
describe("the shipped email module inside a real Worker with the native binding", () => {
  let bundleDir: string;
  let scriptPath: string;

  beforeAll(async () => {
    // Bundle under the test directory: workerd rejects script paths that
    // escape the runtime starting directory with ".." segments, so the bundle
    // must stay below the current working directory.
    bundleDir = await mkdtemp(join(import.meta.dirname, "bundle-"));
    scriptPath = join(bundleDir, "email-worker.mjs");
    await build({
      absWorkingDir: join(import.meta.dirname, ".."),
      entryPoints: ["test/fixtures/email-worker.ts"],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2024",
      outfile: scriptPath,
      logLevel: "silent",
    });
  }, 180_000);

  afterAll(async () => {
    disposeCapture();
    if (bundleDir) await rm(bundleDir, { recursive: true, force: true });
  });

  interface WorkerHandle {
    dispatch(
      path: string,
      init?: { method?: string; headers?: Record<string, string>; body?: string },
    ): Promise<Awaited<ReturnType<Miniflare["dispatchFetch"]>>>;
    postJson(path: string, body: unknown): Promise<Awaited<ReturnType<Miniflare["dispatchFetch"]>>>;
  }

  async function startWorker(options: {
    /** Declare the simulated EMAIL binding at all. */
    emailBinding?: boolean;
    /** The allowlist the simulated binding enforces. */
    allowedSender?: string;
    /** Extra string bindings for the fixture environment. */
    bindings?: Record<string, string>;
  } = {}): Promise<WorkerHandle> {
    const { emailBinding = true, allowedSender = SENDER, bindings = {} } = options;
    const mf = new Miniflare(
      convertV4MiniflareOptions({
        modules: true,
        scriptPath,
        // The simulated Email Sending binding only materializes its RPC
        // surface on a modern compatibility date; the v4 shim's old default
        // would hand the worker an inert binding stub.
        compatibilityDate: "2026-06-25",
        bindings: { SENDER, APP_NAME, ...bindings },
        // The native Email Sending simulation: sends are captured to isolated
        // files instead of being delivered, and the allowlist rejects unlisted
        // senders exactly like the platform configuration does.
        ...(emailBinding
          ? { email: { send_email: [{ name: "EMAIL", allowed_sender_addresses: [allowedSender] }] } }
          : {}),
      }),
    );
    handles.push(mf);
    await mf.ready;
    const dispatch: WorkerHandle["dispatch"] = (path, init) =>
      mf.dispatchFetch(BASE_URL + path, init);
    return {
      dispatch,
      postJson: (path, body) =>
        dispatch(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
    };
  }

  const handles: Miniflare[] = [];
  afterAll(async () => {
    for (const mf of handles) await mf.dispose();
  });

  it("delivers a successful message through the native binding and captures it", async () => {
    const worker = await startWorker();
    await settleCaptures();
    const before = snapshotCaptured();
    const response = await worker.postJson("/send", {
      to: "captured@example.test",
      subject: "Verify your Fixture App email address",
      text: "Confirm your address:\n\nhttps://app.example.com/verify?token=abc\n",
      html: "<p>Confirm your address.</p>",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ delivered: true });
    const captured = await waitForNewCaptured(before);
    expect(captured.texts).toHaveLength(1);
    expect(captured.htmls).toHaveLength(1);
    expect(captured.texts[0]).toContain("Confirm your address");
    expect(captured.htmls[0]).toContain("<p>Confirm your address.</p>");
  });

  it("surfaces a missing binding as a typed configuration failure, never a delivery", async () => {
    const worker = await startWorker({ emailBinding: false });
    await settleCaptures();
    const before = snapshotCaptured();
    const response = await worker.postJson("/send", {
      to: "captured@example.test",
      subject: "Hello",
      text: "Body",
    });
    expect(response.status).toBe(503);
    const body = (await response.json()) as { delivered: boolean; error: string };
    expect(body.delivered).toBe(false);
    expect(body.error).toBe("UziEmailConfigError");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(readCaptured(before)).toEqual({ texts: [], htmls: [] });
  });

  it("surfaces a platform rejection as a typed delivery failure and claims nothing", async () => {
    // The simulated binding enforces its allowlist like the platform does:
    // the fixture sender is not listed, so the native send() rejects.
    const worker = await startWorker({ allowedSender: "someone-else@fixture.test" });
    await settleCaptures();
    const before = snapshotCaptured();
    const response = await worker.postJson("/send", {
      to: "captured@example.test",
      subject: "Hello",
      text: "Body",
    });
    expect(response.status).toBe(502);
    const body = (await response.json()) as { delivered: boolean; error: string };
    expect(body.delivered).toBe(false);
    expect(body.error).toBe("UziEmailDeliveryError");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(readCaptured(before)).toEqual({ texts: [], htmls: [] });
  });

  it("surfaces an invalid sender as a typed configuration failure", async () => {
    const worker = await startWorker({ bindings: { SENDER: "Name <noreply@fixture.test>" } });
    await settleCaptures();
    const before = snapshotCaptured();
    const response = await worker.postJson("/send", {
      to: "captured@example.test",
      subject: "Hello",
      text: "Body",
    });
    expect(response.status).toBe(503);
    const body = (await response.json()) as { delivered: boolean; error: string };
    expect(body.delivered).toBe(false);
    expect(body.error).toBe("UziEmailConfigError");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(readCaptured(before)).toEqual({ texts: [], htmls: [] });
  });

  it("captures the rendered auth template with the link escaped in HTML", async () => {
    const worker = await startWorker();
    await settleCaptures();
    const before = snapshotCaptured();
    const response = await worker.postJson("/verify", {
      to: "verify-me@example.test",
      url: "https://app.example.com/api/auth/verify-email?token=abc123&next=%2Fhome",
    });
    expect(response.status).toBe(200);
    const captured = await waitForNewCaptured(before);
    expect(captured.texts).toHaveLength(1);
    expect(captured.htmls).toHaveLength(1);
    // The plain-text alternative carries the raw link; the HTML encodes it.
    expect(captured.texts[0]).toContain(
      "https://app.example.com/api/auth/verify-email?token=abc123&next=%2Fhome",
    );
    expect(captured.texts[0]).toContain("Verify your Fixture App email address");
    expect(captured.htmls[0]).toContain("token=abc123&amp;next=%2Fhome");
    expect(captured.htmls[0]).toMatch(/<html lang="en">/);
  });

  it("refuses an unsafe link inside the auth callback path before any send", async () => {
    const worker = await startWorker();
    await settleCaptures();
    const before = snapshotCaptured();
    const response = await worker.postJson("/verify", {
      to: "verify-me@example.test",
      url: "javascript:alert(1)",
    });
    expect(response.status).toBe(503);
    const body = (await response.json()) as { delivered: boolean; error: string; message: string };
    expect(body.error).toBe("UziEmailConfigError");
    expect(body.message).not.toContain("alert");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(readCaptured(before)).toEqual({ texts: [], htmls: [] });
  });
});