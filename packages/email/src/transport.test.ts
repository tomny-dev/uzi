import { afterEach, describe, expect, it, vi } from "vitest";
import { isSendEmailBinding, type SendEmailBinding } from "./binding.js";
import { UziEmailConfigError, UziEmailDeliveryError } from "./errors.js";
import { createEmailTransport } from "./transport.js";

const FROM = "noreply@example.com";

interface RecordingBinding extends SendEmailBinding {
  messages: Array<Record<string, unknown>>;
  rejectWith?: unknown;
}

function createRecordingBinding(): RecordingBinding {
  const binding: RecordingBinding = {
    messages: [],
    async send(message) {
      if (binding.rejectWith !== undefined) throw binding.rejectWith;
      binding.messages.push({ ...message });
      return { messageId: `fake-${binding.messages.length}@local.test` };
    },
  };
  return binding;
}

describe("isSendEmailBinding", () => {
  it("accepts the structural send surface and rejects everything else", () => {
    expect(isSendEmailBinding({ send: async () => ({ messageId: "x" }) })).toBe(true);
    expect(isSendEmailBinding(null)).toBe(false);
    expect(isSendEmailBinding(undefined)).toBe(false);
    expect(isSendEmailBinding({})).toBe(false);
    expect(isSendEmailBinding({ send: "no" })).toBe(false);
    expect(isSendEmailBinding("send")).toBe(false);
  });
});

describe("createEmailTransport configuration", () => {
  it("fails closed on a missing or invalid binding", () => {
    expect(() => createEmailTransport({ binding: undefined, from: FROM })).toThrow(UziEmailConfigError);
    expect(() => createEmailTransport({ binding: {}, bindingName: "EMAIL", from: FROM })).toThrow(
      /Missing or invalid native Email Sending binding \(EMAIL\)/,
    );
  });

  it("fails closed on an invalid sender", () => {
    const binding = createRecordingBinding();
    expect(() => createEmailTransport({ binding, from: "Name <noreply@example.com>" })).toThrow(
      UziEmailConfigError,
    );
    expect(() => createEmailTransport({ binding, from: "noreply@example.com, ops@example.com" })).toThrow(
      UziEmailConfigError,
    );
  });
});

describe("transport delivery", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("injects the validated sender and forwards a bounded message", async () => {
    const binding = createRecordingBinding();
    const transport = createEmailTransport({ binding, from: FROM });
    await transport.send({
      to: "user@example.com",
      subject: "Hello",
      text: "Body",
      html: "<p>Body</p>",
      replyTo: "support@example.com",
    });
    expect(binding.messages).toEqual([
      {
        to: "user@example.com",
        from: FROM,
        subject: "Hello",
        text: "Body",
        html: "<p>Body</p>",
        replyTo: "support@example.com",
      },
    ]);
  });

  it("omits absent optional fields from the binding call", async () => {
    const binding = createRecordingBinding();
    const transport = createEmailTransport({ binding, from: FROM });
    await transport.send({ to: "user@example.com", subject: "Hello", text: "Body" });
    expect(binding.messages[0]).toEqual({
      to: "user@example.com",
      from: FROM,
      subject: "Hello",
      text: "Body",
    });
  });

  it("surfaces a rejected delivery as a typed failure without claiming delivery", async () => {
    const binding = createRecordingBinding();
    binding.rejectWith = Object.assign(new Error("from user@example.com not allowed"), {
      code: "E_SENDER_NOT_ALLOWED",
    });
    const transport = createEmailTransport({ binding, from: FROM });
    const error = await transport
      .send({ to: "user@example.com", subject: "Hello", text: "Body" })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UziEmailDeliveryError);
    expect((error as UziEmailDeliveryError).code).toBe("E_SENDER_NOT_ALLOWED");
    // The underlying message carries the sender; it must never surface.
    expect((error as Error).message).not.toContain("user@example.com");
  });

  it("drops unsafe machine codes from rejected-send errors", async () => {
    const binding = createRecordingBinding();
    binding.rejectWith = Object.assign(new Error("boom"), { code: "user@example.com token=abc" });
    const transport = createEmailTransport({ binding, from: FROM });
    const error = (await transport
      .send({ to: "user@example.com", subject: "Hello", text: "Body" })
      .catch((caught: unknown) => caught)) as UziEmailDeliveryError;
    expect(error).toBeInstanceOf(UziEmailDeliveryError);
    expect(error.code).toBeUndefined();
  });

  it("never surfaces an error without a machine code", async () => {
    const binding = createRecordingBinding();
    binding.rejectWith = new Error("email from noreply@example.com not allowed");
    const transport = createEmailTransport({ binding, from: FROM });
    const error = (await transport
      .send({ to: "user@example.com", subject: "Hello", text: "Body" })
      .catch((caught: unknown) => caught)) as UziEmailDeliveryError;
    expect(error).toBeInstanceOf(UziEmailDeliveryError);
    expect(error.code).toBeUndefined();
    expect(error.message).not.toMatch(/example\.com/);
  });

  it("attempts exactly one delivery per send: no automatic retry or duplicate", async () => {
    const binding = createRecordingBinding();
    binding.rejectWith = new Error("rejected");
    const transport = createEmailTransport({ binding, from: FROM });
    await expect(
      transport.send({ to: "user@example.com", subject: "Hello", text: "Body" }),
    ).rejects.toBeInstanceOf(UziEmailDeliveryError);
    expect(binding.messages).toHaveLength(0);
    // A second, successful call is the caller's explicit choice, not an
    // automatic duplicate of the rejected one.
    binding.rejectWith = undefined;
    await transport.send({ to: "user@example.com", subject: "Hello", text: "Body" });
    expect(binding.messages).toHaveLength(1);
  });

  it("validates every message against the shared bounds before sending", async () => {
    const binding = createRecordingBinding();
    const transport = createEmailTransport({ binding, from: FROM });
    const base = { subject: "Hello", text: "Body" };
    await expect(transport.send({ ...base, to: "bad recipient" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(transport.send({ ...base, to: "user@example.com", subject: "" })).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(
      transport.send({ ...base, to: "user@example.com", text: undefined }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(
      transport.send({
        to: "user@example.com",
        subject: "s\r\nBcc: evil@example.com",
        text: "Body",
      }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    await expect(
      transport.send({ to: "user@example.com", subject: "Hello", text: "Body", replyTo: "bad" }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(binding.messages).toHaveLength(0);
  });

  it("never logs recipients, bodies, links or tokens", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    const warns = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const binding = createRecordingBinding();
    binding.rejectWith = new Error("rejected with user@example.com in the message");
    const transport = createEmailTransport({ binding, from: FROM });
    await expect(
      transport.send({
        to: "user@example.com",
        subject: "Verify",
        text: "https://app.example.com/verify?token=secret",
      }),
    ).rejects.toBeInstanceOf(UziEmailDeliveryError);
    expect(logs).not.toHaveBeenCalled();
    expect(warns).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });
});