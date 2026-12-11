import { UziEmailConfigError, UziEmailDeliveryError } from "./errors.js";
import { parseEmailSender } from "./sender.js";

/**
 * Structural surface of the native Cloudflare Email Sending binding (the
 * `send()` method of a `send_email` binding). Declared structurally so the
 * module needs no provider SDK, types package or Worker runtime import.
 * This is the outbound Email Sending binding, not inbound email routing.
 */
export interface UziSendEmailBinding {
  send(message: {
    to: string;
    from: string;
    subject: string;
    text?: string;
    html?: string;
  }): Promise<{ messageId: string }>;
}

/** Structural check for the native Email Sending binding surface. */
export function isSendEmailBinding(value: unknown): value is UziSendEmailBinding {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as UziSendEmailBinding).send === "function"
  );
}

/**
 * Read the Email Sending binding from an environment record (a Worker
 * `env`, for example), never from globals. A missing or invalid binding is a
 * configuration failure and throws {@link UziEmailConfigError} before any
 * message is built; the error names the binding but carries no message
 * content.
 */
export function requireSendEmailBinding<Env extends object>(
  env: Env,
  name: keyof Env & string,
): UziSendEmailBinding {
  const value: unknown = env[name];
  if (!isSendEmailBinding(value)) {
    throw new UziEmailConfigError(
      `Missing or invalid Cloudflare Email Sending binding: ${name}`,
    );
  }
  return value;
}

/** Bounded message limits; oversized inputs are rejected before any send. */
export interface UziEmailLimits {
  /** Maximum subject length in characters; defaults to 256. */
  maxSubjectLength?: number;
  /** Maximum plain-text body length in characters; defaults to 64,000. */
  maxTextLength?: number;
  /** Maximum HTML body length in characters; defaults to 256,000. */
  maxHtmlLength?: number;
}

const DEFAULT_LIMITS = {
  maxSubjectLength: 256,
  maxTextLength: 64_000,
  maxHtmlLength: 256_000,
} as const;

/** One outgoing message, addressed and framed by the sender configuration. */
export interface UziEmailMessage {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}

/**
 * The confirmed outcome of a delivered send. `delivered` is only ever
 * `true` when the binding resolved with a message id; a rejected send
 * throws instead of producing a result, so delivery is never claimed on
 * rejection.
 */
export interface UziEmailDeliveryResult {
  delivered: true;
  messageId: string;
}

export interface UziEmailSender {
  /**
   * Deliver exactly one message through the injected binding. The sender
   * never retries and never sends a message twice: one call performs at
   * most one `send()` attempt. Callers own any retry decision and must not
   * retry blindly, because a rejected send gives no guarantee the message
   * was not accepted downstream.
   */
  send(message: UziEmailMessage): Promise<UziEmailDeliveryResult>;
}

export interface UziEmailSenderConfig {
  /** The injected native binding (or any structurally compatible transport). */
  binding: UziSendEmailBinding;
  /** The app-owned, allowlisted sender address for every message. */
  from: string;
  /** Optional bounded-input overrides; defaults are conservative. */
  limits?: UziEmailLimits;
}

function resolveLimits(limits: UziEmailLimits | undefined): {
  maxSubjectLength: number;
  maxTextLength: number;
  maxHtmlLength: number;
} {
  const resolved = { ...DEFAULT_LIMITS, ...limits };
  for (const key of ["maxSubjectLength", "maxTextLength", "maxHtmlLength"] as const) {
    const value = resolved[key];
    if (!Number.isInteger(value) || value <= 0) {
      throw new UziEmailConfigError(`email limits.${key} must be a positive integer`);
    }
  }
  return resolved;
}

function assertBoundedText(value: unknown, field: string, max: number, required: boolean): void {
  if (value === undefined || value === null) {
    if (required) {
      throw new UziEmailConfigError(`email ${field} must be a non-empty string`);
    }
    return;
  }
  if (typeof value !== "string") {
    throw new UziEmailConfigError(`email ${field} must be a string`);
  }
  if (required && value.trim() === "") {
    throw new UziEmailConfigError(`email ${field} must be a non-empty string`);
  }
  if (value.length > max) {
    throw new UziEmailConfigError(
      `email ${field} exceeds the ${max} character limit; the message was not sent`,
    );
  }
}

/**
 * Build a validated sender around an injected binding. The sender address is
 * parsed once at construction, so an invalid or non-allowlisted-shaped
 * sender fails as a configuration error before any message exists. Every
 * send validates recipients and bounded message parts, performs exactly one
 * binding call and converts a rejection into {@link UziEmailDeliveryError}
 * without message content, recipients or links. Nothing is ever logged here.
 */
export function createUziEmailSender(config: UziEmailSenderConfig): UziEmailSender {
  if (!isSendEmailBinding(config.binding)) {
    throw new UziEmailConfigError(
      "createUziEmailSender requires a structurally valid Email Sending binding",
    );
  }
  const from = parseEmailSender(config.from, "from");
  const limits = resolveLimits(config.limits);

  return {
    async send(message: UziEmailMessage): Promise<UziEmailDeliveryResult> {
      const to = parseEmailSender(message?.to, "to");
      assertBoundedText(message?.subject, "subject", limits.maxSubjectLength, true);
      assertBoundedText(message?.text, "text", limits.maxTextLength, false);
      assertBoundedText(message?.html, "html", limits.maxHtmlLength, false);
      try {
        const result = await config.binding.send({
          to,
          from,
          subject: message.subject,
          ...(message.text !== undefined && { text: message.text }),
          ...(message.html !== undefined && { html: message.html }),
        });
        const messageId = (result as { messageId?: unknown } | null | undefined)?.messageId;
        if (typeof messageId !== "string" || messageId === "") {
          // The binding resolved without confirming a message id: treat the
          // send as unconfirmed rather than claiming delivery.
          throw new UziEmailDeliveryError(
            "Email Sending binding resolved without a message id; delivery is unconfirmed",
          );
        }
        return { delivered: true, messageId };
      } catch (error) {
        if (error instanceof UziEmailDeliveryError) throw error;
        const code = (error as { code?: unknown } | null | undefined)?.code;
        throw new UziEmailDeliveryError(
          "Email delivery was rejected by the sending binding; the message was not confirmed delivered",
          typeof code === "string" && code !== "" ? code : undefined,
        );
      }
    },
  };
}