// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  createPasswordResetEmailCallback,
  createVerificationEmailCallback,
  type UziEmailCallbackContext,
} from "./callbacks.js";
import { UziEmailSendError } from "./errors.js";
import { createUziEmailSender } from "./sender.js";
import type { UziEmailMessage, UziEmailTransport } from "./transport.js";

const VERIFY_URL = "https://app.example.com/api/auth/verify-email?token=abc";

function recordingTransport(): { transport: UziEmailTransport; messages: UziEmailMessage[] } {
  const messages: UziEmailMessage[] = [];
  return {
    messages,
    transport: {
      async send(message: UziEmailMessage): Promise<unknown> {
        messages.push(message);
        return { messageId: "test" };
      },
    },
  };
}

describe("Better Auth callback helpers", () => {
  it("map the verification callback onto one sender call", async () => {
    const { transport, messages } = recordingTransport();
    const sender = createUziEmailSender({ transport, from: "noreply@example.com" });
    const callback = createVerificationEmailCallback(sender);
    const context: UziEmailCallbackContext = {
      user: { email: "user@example.com", name: "User" },
      url: VERIFY_URL,
      token: "abc",
    };
    await expect(callback(context)).resolves.toBeUndefined();
    expect(messages).toHaveLength(1);
    expect(messages[0]!.to).toBe("user@example.com");
    expect(messages[0]!.text).toContain(VERIFY_URL);
  });

  it("map the password-reset callback onto one sender call", async () => {
    const { transport, messages } = recordingTransport();
    const sender = createUziEmailSender({ transport, from: "noreply@example.com" });
    const callback = createPasswordResetEmailCallback(sender);
    await callback({ user: { email: "user@example.com" }, url: "https://app.example.com/api/auth/reset-password?token=r" });
    expect(messages).toHaveLength(1);
    expect(messages[0]!.subject).toContain("reset");
  });

  it("propagate typed send failures to Better Auth without swallowing or retrying", async () => {
    let calls = 0;
    const transport: UziEmailTransport = {
      async send(): Promise<unknown> {
        calls += 1;
        throw new Error("email to user@example.com not allowed");
      },
    };
    const sender = createUziEmailSender({ transport, from: "noreply@example.com" });
    const callback = createVerificationEmailCallback(sender);
    await expect(
      callback({ user: { email: "user@example.com" }, url: VERIFY_URL }),
    ).rejects.toBeInstanceOf(UziEmailSendError);
    expect(calls).toBe(1);
  });
});