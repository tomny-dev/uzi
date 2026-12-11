import { describe, expect, it, vi } from "vitest";
import {
  UziEmailConfigError,
  UziEmailDeliveryError,
  createUziEmailSender,
  isSendEmailBinding,
  requireSendEmailBinding,
  type UziEmailMessage,
  type UziSendEmailBinding,
} from "./index.js";

function fakeBinding(
  send?: (message: { to: string; from: string; subject: string; text?: string; html?: string }) => Promise<{ messageId: string }>,
): UziSendEmailBinding & { calls: UziEmailMessage[] } {
  const calls: UziEmailMessage[] = [];
  return {
    calls,
    async send(message) {
      if (send) return send(message);
      calls.push(message);
      return { messageId: `<test-${calls.length}@uzi.test>` };
    },
  };
}

const baseMessage: UziEmailMessage = {
  to: "user@example.com",
  subject: "Verify your app email address",
  text: "Verify:\n\nhttps://app.example.com/verify?token=abc",
};

describe("sender validation", () => {
  it("rejects a missing or structurally invalid binding at construction", () => {
    expect(() => createUziEmailSender({ binding: undefined as never, from: "noreply@example.com" })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ binding: {} as never, from: "noreply@example.com" })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ binding: { send: "no" } as never, from: "noreply@example.com" })).toThrow(UziEmailConfigError);
  });

  it("rejects invalid senders before any message exists", () => {
    for (const from of ["", "  ", "not-an-address", "Uzi <noreply@example.com>", "<noreply@example.com>", "a@b", "a@@b.example", `${"x".repeat(250)}@example.com`, "noreply@example.com\n", " a@example.com"]) {
      expect(() => createUziEmailSender({ binding: fakeBinding(), from })).toThrow(UziEmailConfigError);
    }
  });

  it("does not echo the sender value in validation errors", () => {
    try {
      createUziEmailSender({ binding: fakeBinding(), from: "Secret Person <secret-person@example.com>" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).not.toContain("secret-person");
    }
  });

  it("accepts a bare validated sender", () => {
    const sender = createUziEmailSender({ binding: fakeBinding(), from: "noreply@example.com" });
    expect(sender).toBeDefined();
  });

  it("rejects invalid limit configuration", () => {
    expect(() => createUziEmailSender({ binding: fakeBinding(), from: "noreply@example.com", limits: { maxSubjectLength: 0 } })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ binding: fakeBinding(), from: "noreply@example.com", limits: { maxTextLength: 1.5 } })).toThrow(UziEmailConfigError);
  });
});

describe("requireSendEmailBinding", () => {
  it("returns the binding from an environment record", () => {
    const binding = fakeBinding();
    const env = { EMAIL: binding };
    expect(requireSendEmailBinding(env, "EMAIL")).toBe(binding);
  });

  it("throws a typed configuration failure for a missing or invalid binding", () => {
    expect(() => requireSendEmailBinding<{ EMAIL?: UziSendEmailBinding }>({}, "EMAIL")).toThrow(UziEmailConfigError);
    expect(() => requireSendEmailBinding({ EMAIL: { send: 42 } }, "EMAIL")).toThrow(UziEmailConfigError);
    expect(() => requireSendEmailBinding({ EMAIL: null }, "EMAIL")).toThrow(/Missing or invalid Cloudflare Email Sending binding: EMAIL/);
  });

  it("recognizes the structural binding surface", () => {
    expect(isSendEmailBinding({ send: () => Promise.resolve({ messageId: "x" }) })).toBe(true);
    expect(isSendEmailBinding({})).toBe(false);
    expect(isSendEmailBinding(null)).toBe(false);
  });
});

describe("send delivery semantics", () => {
  it("delivers once and returns the confirmed message id", async () => {
    const binding = fakeBinding();
    const sender = createUziEmailSender({ binding, from: "noreply@example.com" });
    const result = await sender.send(baseMessage);
    expect(result).toEqual({ delivered: true, messageId: "<test-1@uzi.test>" });
    expect(binding.calls).toHaveLength(1);
    expect(binding.calls[0]).toMatchObject({ to: "user@example.com", from: "noreply@example.com" });
  });

  it("never retries or duplicates a send", async () => {
    let calls = 0;
    const binding = fakeBinding(async () => {
      calls += 1;
      throw new Error("rejected");
    });
    const sender = createUziEmailSender({ binding, from: "noreply@example.com" });
    await expect(sender.send(baseMessage)).rejects.toBeInstanceOf(UziEmailDeliveryError);
    expect(calls).toBe(1);
  });

  it("surfaces a rejected delivery as a typed failure with only the platform code", async () => {
    const binding = fakeBinding(async () => {
      throw Object.assign(new Error("email from noreply@example.com not allowed"), { code: "SENDER_NOT_ALLOWED" });
    });
    const sender = createUziEmailSender({ binding, from: "noreply@example.com" });
    const error = await sender.send(baseMessage).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UziEmailDeliveryError);
    expect((error as UziEmailDeliveryError).code).toBe("SENDER_NOT_ALLOWED");
    expect((error as Error).message).not.toContain("user@example.com");
    expect((error as Error).message).not.toContain("token=abc");
    expect((error as Error).message).not.toContain("noreply@example.com");
  });

  it("never claims delivery when the binding resolves without a message id", async () => {
    const binding = fakeBinding(async () => ({} as { messageId: string }));
    const sender = createUziEmailSender({ binding, from: "noreply@example.com" });
    await expect(sender.send(baseMessage)).rejects.toBeInstanceOf(UziEmailDeliveryError);
  });

  it("validates recipients and bounded parts before sending", async () => {
    const binding = fakeBinding();
    const sender = createUziEmailSender({ binding, from: "noreply@example.com", limits: { maxSubjectLength: 10 } });
    await expect(sender.send({ ...baseMessage, to: "not-an-address" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(sender.send({ ...baseMessage, to: "user@example.com,user2@example.com" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(sender.send({ ...baseMessage, subject: "far too long subject" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(sender.send({ ...baseMessage, subject: "" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(sender.send({ ...baseMessage, html: "x".repeat(20) })).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(binding.calls).toHaveLength(0);
  });

  it("never logs anything during validation or delivery", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const binding = fakeBinding(async () => {
      throw new Error("nope");
    });
    const sender = createUziEmailSender({ binding, from: "noreply@example.com" });
    await sender.send(baseMessage).catch(() => {});
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
    err.mockRestore();
  });
});