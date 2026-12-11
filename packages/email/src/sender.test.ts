// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MissingEmailBindingError, UziEmailConfigError, UziEmailSendError } from "./errors.js";
import { createUziEmailSender, type UziEmailSenderConfig } from "./sender.js";
import type { UziEmailMessage, UziEmailTransport } from "./transport.js";
import { requireEmailBinding } from "./transport.js";

const FROM = "noreply@example.com";
const VERIFY_URL = "https://app.example.com/api/auth/verify-email?token=abc";

function fakeTransport(impl?: (message: UziEmailMessage) => Promise<unknown>): {
  transport: UziEmailTransport;
  messages: UziEmailMessage[];
} {
  const messages: UziEmailMessage[] = [];
  const transport: UziEmailTransport = {
    async send(message: UziEmailMessage): Promise<unknown> {
      messages.push(message);
      return impl ? impl(message) : { messageId: "test" };
    },
  };
  return { transport, messages };
}

function baseConfig(overrides: Partial<UziEmailSenderConfig> = {}): UziEmailSenderConfig {
  const { transport } = fakeTransport();
  return { transport, from: FROM, branding: { appName: "Example" }, ...overrides };
}

describe("requireEmailBinding", () => {
  it("returns a structurally valid binding and rejects missing ones", () => {
    const { transport } = fakeTransport();
    const env = { EMAIL_SENDING: transport };
    expect(requireEmailBinding(env, "EMAIL_SENDING")).toBe(transport);
    for (const value of [undefined, null, {}, { send: "no" }, 42]) {
      let error: unknown;
      try {
        requireEmailBinding({ EMAIL_SENDING: value }, "EMAIL_SENDING");
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(MissingEmailBindingError);
      expect((error as Error).message).toContain("EMAIL_SENDING");
    }
  });
});

describe("createUziEmailSender configuration", () => {
  it("rejects a missing or invalid transport, sender and branding up front", () => {
    const { transport } = fakeTransport();
    expect(() => createUziEmailSender({ ...baseConfig(), transport: undefined as never })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ ...baseConfig(), transport: { send: "no" } as never })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ ...baseConfig(), from: "not-an-email" })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ ...baseConfig(), replyTo: "bad" })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ ...baseConfig(), branding: { accentColor: "red" } })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ ...baseConfig(), allowInsecureLoopback: "yes" as never })).toThrow(UziEmailConfigError);
    expect(() => createUziEmailSender({ ...baseConfig(), bindingName: "x".repeat(65) })).toThrow(UziEmailConfigError);
    // Configuration errors never echo the offending values.
    let error: unknown;
    try {
      createUziEmailSender({ ...baseConfig(), from: "victim@example.com extra" });
    } catch (caught) {
      error = caught;
    }
    expect((error as Error).message).not.toContain("victim@example.com");
  });
});

describe("verification and reset sends", () => {
  it("composes one bounded message per send and reports delivery only on acceptance", async () => {
    const { transport, messages } = fakeTransport();
    const sender = createUziEmailSender({ transport, from: FROM, replyTo: "help@example.com", branding: { appName: "Example" } });

    await expect(sender.sendVerificationEmail({ to: "user@example.com", url: VERIFY_URL, name: "User" })).resolves.toEqual({ delivered: true });
    expect(messages).toHaveLength(1);
    const message = messages[0]!;
    expect(message.to).toBe("user@example.com");
    expect(message.from).toBe(FROM);
    expect(message.replyTo).toBe("help@example.com");
    expect(message.subject).toContain("Example");
    expect(message.text).toContain(VERIFY_URL);
    expect(message.html).toContain(VERIFY_URL);

    await sender.sendPasswordResetEmail({ to: "user@example.com", url: "https://app.example.com/reset?token=r" });
    expect(messages).toHaveLength(2);
    expect(messages[1]!.subject).toContain("reset");
  });

  it("validates the action URL before touching the transport", async () => {
    const { transport, messages } = fakeTransport();
    const sender = createUziEmailSender({ transport, from: FROM });
    await expect(sender.sendVerificationEmail({ to: "user@example.com", url: "http://app.example.com/verify" })).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(messages).toHaveLength(0);
  });

  it("accepts loopback action URLs only with the explicit opt-in", async () => {
    const { transport } = fakeTransport();
    const sender = createUziEmailSender({ transport, from: FROM });
    await expect(sender.sendVerificationEmail({ to: "user@example.com", url: "http://localhost:3000/verify" })).rejects.toBeInstanceOf(UziEmailConfigError);
    const dev = createUziEmailSender({ transport, from: FROM, allowInsecureLoopback: true });
    await expect(dev.sendVerificationEmail({ to: "user@example.com", url: "http://localhost:3000/verify" })).resolves.toEqual({ delivered: true });
  });
});

describe("send failures", () => {
  it("surfaces binding rejections as typed failures without claiming delivery or retrying", async () => {
    const { transport, messages } = fakeTransport(async () => {
      throw new Error("email to victim@example.com not allowed");
    });
    const sender = createUziEmailSender({ transport, from: FROM, bindingName: "EMAIL_SENDING" });
    let error: unknown;
    await sender
      .sendVerificationEmail({ to: "victim@example.com", url: VERIFY_URL })
      .catch((caught) => {
        error = caught;
      });
    expect(error).toBeInstanceOf(UziEmailSendError);
    const sendError = error as UziEmailSendError;
    expect(sendError.reason).toBe("not_allowed");
    expect(sendError.message).toContain("EMAIL_SENDING");
    // The transport's message can quote the recipient; the typed error must not.
    expect(sendError.message).not.toContain("victim@example.com");
    expect(messages).toHaveLength(1);
  });

  it("classifies other transport failures as unconfirmed delivery", async () => {
    const { transport } = fakeTransport(async () => {
      throw new Error("socket exploded");
    });
    const sender = createUziEmailSender({ transport, from: FROM });
    await expect(sender.sendMessage({ to: "user@example.com", subject: "s", text: "t", html: "<p>t</p>" })).rejects.toMatchObject({
      name: "UziEmailSendError",
      reason: "transport_failed",
    });
  });
});

describe("message bounds", () => {
  it("rejects oversized or header-breaking messages before the transport", async () => {
    const { transport, messages } = fakeTransport();
    const sender = createUziEmailSender({ transport, from: FROM });
    const base = { to: "user@example.com", subject: "s", text: "t", html: "<p>t</p>" };
    await expect(sender.sendMessage({ ...base, subject: "x".repeat(513) })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(sender.sendMessage({ ...base, text: "x".repeat(256 * 1024 + 1) })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(sender.sendMessage({ ...base, to: "user@no-dot" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(
      sender.sendMessage({ ...base, headers: { "X-Test": "ok\r\nBcc: evil@example.org" } }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(
      sender.sendMessage({ ...base, headers: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`X-${i}`, "v"])) }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(messages).toHaveLength(0);
  });

  it("passes validated headers through exactly once", async () => {
    const { transport, messages } = fakeTransport();
    const sender = createUziEmailSender({ transport, from: FROM });
    await sender.sendMessage({ to: "user@example.com", subject: "s", text: "t", html: "<p>t</p>", headers: { "X-Entity": "uzi" } });
    expect(messages[0]!.headers).toEqual({ "X-Entity": "uzi" });
  });
});