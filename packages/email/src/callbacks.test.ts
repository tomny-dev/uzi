import { describe, expect, it, vi } from "vitest";
import {
  UziEmailConfigError,
  UziEmailDeliveryError,
  createPasswordResetEmailCallback,
  createUziEmailSender,
  createVerificationEmailCallback,
  type UziSendEmailBinding,
} from "./index.js";

const TRUSTED = ["https://app.example.com"];
const branding = { appName: "Example App" };
const verifyUrl = "https://app.example.com/verify-email?token=verify-token";
const resetUrl = "https://app.example.com/reset?token=reset-token";

function recordingBinding(sent: Array<Record<string, unknown>>): UziSendEmailBinding {
  return {
    async send(message) {
      sent.push({ ...message });
      return { messageId: `<m${sent.length}@uzi.test>` };
    },
  };
}

describe("createVerificationEmailCallback", () => {
  it("renders and delivers through the injected sender", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const callback = createVerificationEmailCallback({
      sender: createUziEmailSender({ binding: recordingBinding(sent), from: "noreply@example.com" }),
      branding,
      trustedOrigins: TRUSTED,
    });
    await callback({ user: { email: "user@example.com" }, url: verifyUrl, token: "verify-token" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "user@example.com",
      from: "noreply@example.com",
      subject: "Verify your Example App email address",
    });
    expect(String(sent[0].text)).toContain(verifyUrl);
    expect(String(sent[0].html)).toContain("verify-token");
  });

  it("propagates a rejected delivery instead of swallowing it", async () => {
    const callback = createVerificationEmailCallback({
      sender: createUziEmailSender({
        binding: {
          async send() {
            throw new Error("rejected");
          },
        },
        from: "noreply@example.com",
      }),
      branding,
      trustedOrigins: TRUSTED,
    });
    await expect(
      callback({ user: { email: "user@example.com" }, url: verifyUrl }),
    ).rejects.toBeInstanceOf(UziEmailDeliveryError);
  });

  it("refuses untrusted links and rejects configuration without a sender or origins", async () => {
    const callback = createVerificationEmailCallback({
      sender: createUziEmailSender({ binding: recordingBinding([]), from: "noreply@example.com" }),
      branding,
      trustedOrigins: TRUSTED,
    });
    await expect(
      callback({ user: { email: "user@example.com" }, url: "https://evil.example.com/v" }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(() =>
      createVerificationEmailCallback({ sender: undefined as never, branding, trustedOrigins: TRUSTED }),
    ).toThrow(UziEmailConfigError);
    expect(() =>
      createVerificationEmailCallback({
        sender: createUziEmailSender({ binding: recordingBinding([]), from: "noreply@example.com" }),
        branding,
        trustedOrigins: [],
      }),
    ).toThrow(UziEmailConfigError);
  });

  it("never logs recipients, tokens or links", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const callback = createVerificationEmailCallback({
      sender: createUziEmailSender({ binding: recordingBinding([]), from: "noreply@example.com" }),
      branding,
      trustedOrigins: TRUSTED,
    });
    await callback({ user: { email: "user@example.com" }, url: verifyUrl, token: "verify-token" });
    await callback({ user: { email: "user@example.com" }, url: "https://evil.example.com/v" }).catch(() => {});
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
    err.mockRestore();
  });
});

describe("createPasswordResetEmailCallback", () => {
  it("renders and delivers the reset message through the injected sender", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const callback = createPasswordResetEmailCallback({
      sender: createUziEmailSender({ binding: recordingBinding(sent), from: "noreply@example.com" }),
      branding,
      trustedOrigins: TRUSTED,
    });
    await callback({ user: { email: "user@example.com" }, url: resetUrl, token: "reset-token" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "user@example.com",
      subject: "Reset your Example App password",
    });
    expect(String(sent[0].text)).toContain(resetUrl);
  });

  it("propagates delivery rejections without retrying", async () => {
    let calls = 0;
    const callback = createPasswordResetEmailCallback({
      sender: createUziEmailSender({
        binding: {
          async send() {
            calls += 1;
            throw new Error("rejected");
          },
        },
        from: "noreply@example.com",
      }),
      branding,
      trustedOrigins: TRUSTED,
    });
    await expect(
      callback({ user: { email: "user@example.com" }, url: resetUrl }),
    ).rejects.toBeInstanceOf(UziEmailDeliveryError);
    expect(calls).toBe(1);
  });
});