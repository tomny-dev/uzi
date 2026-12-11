import type { BetterAuthOptions } from "better-auth";
import { describe, expect, it } from "vitest";
import {
  createAuthEmailCallbacks,
  createPasswordResetEmailSender,
  createVerificationEmailSender,
} from "./auth-helpers.js";
import { UziEmailConfigError, UziEmailDeliveryError } from "./errors.js";
import type { UziEmailTransport, UziEmailOutboundMessage } from "./transport.js";

const BRANDING = { appName: "Example App" };
const URL_VALUE = "https://app.example.com/api/auth/verify-email?token=abc123";

interface RecordingTransport extends UziEmailTransport {
  readonly from: string;
  sent: UziEmailOutboundMessage[];
  failWith?: unknown;
  send(message: UziEmailOutboundMessage): Promise<void>;
}

function createRecordingTransport(): RecordingTransport {
  const transport: RecordingTransport = {
    from: "noreply@example.com",
    sent: [],
    async send(message) {
      if (transport.failWith !== undefined) throw transport.failWith;
      transport.sent.push({ ...message });
    },
  };
  return transport;
}

// Type-level proof: the helper callbacks are assignable to the pinned
// Better Auth callback positions without casts, preserving library
// semantics. This assignment must keep compiling against better-auth 1.7.30.
type VerificationSlot = NonNullable<BetterAuthOptions["emailVerification"]>["sendVerificationEmail"];
type ResetSlot = NonNullable<BetterAuthOptions["emailAndPassword"]>["sendResetPassword"];

describe("Better Auth email callback helpers", () => {
  it("assign to the pinned Better Auth callback positions", () => {
    const transport = createRecordingTransport();
    const verification: VerificationSlot = createVerificationEmailSender(transport, {
      branding: BRANDING,
    });
    const reset: ResetSlot = createPasswordResetEmailSender(transport, { branding: BRANDING });
    expect(typeof verification).toBe("function");
    expect(typeof reset).toBe("function");
  });

  it("verification callback renders the template and sends one message", async () => {
    const transport = createRecordingTransport();
    const sendVerificationEmail = createVerificationEmailSender(transport, { branding: BRANDING });
    await sendVerificationEmail({
      user: { email: "user@example.com", name: "User" },
      url: URL_VALUE,
      token: "abc123",
    });
    expect(transport.sent).toHaveLength(1);
    const message = transport.sent[0]!;
    expect(message.to).toBe("user@example.com");
    expect(message.subject).toBe("Verify your Example App email address");
    expect(message.text).toContain(URL_VALUE);
    expect(message.html).toContain(URL_VALUE);
  });

  it("reset callback renders the reset template and sends one message", async () => {
    const transport = createRecordingTransport();
    const sendResetPassword = createPasswordResetEmailSender(transport, { branding: BRANDING });
    await sendResetPassword({
      user: { email: "user@example.com" },
      url: URL_VALUE.replace("verify-email", "reset-password"),
      token: "abc123",
    });
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]!.subject).toBe("Reset your Example App password");
  });

  it("bundled callbacks match the individual builders", async () => {
    const transport = createRecordingTransport();
    const callbacks = createAuthEmailCallbacks(transport, { branding: BRANDING });
    await callbacks.sendVerificationEmail({ user: { email: "a@example.com" }, url: URL_VALUE });
    await callbacks.sendResetPassword({
      user: { email: "b@example.com" },
      url: "https://app.example.com/api/auth/reset-password?token=x",
    });
    expect(transport.sent.map((message) => message.to)).toEqual(["a@example.com", "b@example.com"]);
  });

  it("propagates delivery rejections untouched so the auth library keeps its semantics", async () => {
    const transport = createRecordingTransport();
    const rejection = new UziEmailDeliveryError("Email delivery failed");
    transport.failWith = rejection;
    const sendVerificationEmail = createVerificationEmailSender(transport, { branding: BRANDING });
    await expect(
      sendVerificationEmail({ user: { email: "user@example.com" }, url: URL_VALUE }),
    ).rejects.toBe(rejection);
    // No retry and no duplicate: the rejected attempt stayed a single call.
    expect(transport.sent).toHaveLength(0);
  });

  it("propagates configuration failures from unsafe links", async () => {
    const transport = createRecordingTransport();
    const sendResetPassword = createPasswordResetEmailSender(transport, { branding: BRANDING });
    await expect(
      sendResetPassword({
        user: { email: "user@example.com" },
        url: "javascript:alert(1)",
      }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(transport.sent).toHaveLength(0);
  });
});

describe("trusted-origin contract in auth callbacks", () => {
  const allowlist = { trustedOrigins: ["https://app.example.com"] };

  it("rejects a cross-origin callback URL before any send", async () => {
    const transport = createRecordingTransport();
    const sendVerificationEmail = createVerificationEmailSender(transport, {
      branding: BRANDING,
      ...allowlist,
    });
    await expect(
      sendVerificationEmail({
        user: { email: "user@example.com" },
        url: "https://evil.example.com/api/auth/verify-email?token=abc123",
      }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    expect(transport.sent).toHaveLength(0);
  });

  it("accepts an exact configured origin including a non-default port", async () => {
    const transport = createRecordingTransport();
    const ported = { trustedOrigins: ["https://app.example.com:8443"] };
    const sendVerificationEmail = createVerificationEmailSender(transport, {
      branding: BRANDING,
      ...ported,
    });
    await expect(
      sendVerificationEmail({
        user: { email: "user@example.com" },
        url: "https://app.example.com:9443/api/auth/verify-email?token=abc123",
      }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    await sendVerificationEmail({
      user: { email: "user@example.com" },
      url: "https://app.example.com:8443/api/auth/verify-email?token=abc123",
    });
    expect(transport.sent).toHaveLength(1);
  });

  it("requires the explicit loopback opt-in for local callback URLs", async () => {
    const transport = createRecordingTransport();
    const sendResetPassword = createPasswordResetEmailSender(transport, { branding: BRANDING });
    const loopback = "http://localhost:3000/api/auth/reset-password?token=abc123";
    await expect(
      sendResetPassword({ user: { email: "user@example.com" }, url: loopback }),
    ).rejects.toBeInstanceOf(UziEmailConfigError);
    const optedIn = createPasswordResetEmailSender(transport, {
      branding: BRANDING,
      allowInsecureLoopback: true,
    });
    await optedIn({ user: { email: "user@example.com" }, url: loopback });
    expect(transport.sent).toHaveLength(1);
  });
});