import { isSendEmailBinding, type SendEmailBinding } from "./binding.js";
import { UziEmailConfigError, UziEmailDeliveryError } from "./errors.js";
import {
  assertValidBodies,
  assertValidRecipient,
  assertValidSender,
  assertValidSubject,
  isValidEmailAddress,
} from "./validation.js";

/**
 * One outbound message. `from` is not part of this shape: the transport
 * injects the validated app-owned sender at construction time, so no call
 * site can substitute a different sender.
 */
export interface UziEmailOutboundMessage {
  /** A single bare validated recipient address. */
  to: string;
  subject: string;
  text?: string;
  html?: string;
  /** Optional reply-to; must be a bare validated address when provided. */
  replyTo?: string;
}

/**
 * The typed delivery surface applications and template helpers use. Exactly
 * one delivery attempt happens per `send` call: there is no automatic retry
 * and no duplicate send, so a caller-owned retry policy stays the only path
 * to a second attempt.
 */
export interface UziEmailTransport {
  /** The validated app-owned sender every message uses. */
  readonly from: string;
  /**
   * Hand one message to the injected binding. Resolves when the platform
   * accepted the message (not proof of recipient delivery) and throws
   * {@link UziEmailDeliveryError} when the platform rejected the send. Never
   * logs recipients, bodies, links or tokens.
   */
  send(message: UziEmailOutboundMessage): Promise<void>;
}

export interface CreateEmailTransportConfig {
  /**
   * The application's native Email Sending binding value, for example the
   * `EMAIL` binding from its Worker environment. Missing or structurally
   * invalid values fail closed with {@link UziEmailConfigError}.
   */
  binding: unknown;
  /** Optional binding name used only to make configuration errors actionable. */
  bindingName?: string;
  /** The app-owned sender address; must be a bare validated address. */
  from: string;
}

/** Platform machine codes are safe to surface only in this restricted shape. */
const SAFE_MACHINE_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

/**
 * Extract a safe platform machine code from a rejected-send error. The
 * original error message is never read: platform rejections can carry the
 * recipient or sender address, and message content must never escape.
 */
function safeMachineCode(error: unknown): string | undefined {
  const candidate = (error as { code?: unknown } | null)?.code;
  return typeof candidate === "string" && SAFE_MACHINE_CODE_PATTERN.test(candidate)
    ? candidate
    : undefined;
}

/**
 * Build the typed delivery surface around the application's injected native
 * binding. The binding and sender are validated once here, fail-closed, and
 * every message is validated again per send against shared bounds. Nothing
 * is logged and no delivery is ever retried automatically.
 */
export function createEmailTransport(config: CreateEmailTransportConfig): UziEmailTransport {
  if (!isSendEmailBinding(config.binding)) {
    const name = config.bindingName ? ` (${config.bindingName})` : "";
    throw new UziEmailConfigError(
      `Missing or invalid native Email Sending binding${name}; declare a send_email binding in your Wrangler configuration and inject it`,
    );
  }
  assertValidSender(config.from);
  const binding: SendEmailBinding = config.binding;
  const from = config.from;

  return {
    from,
    async send(message: UziEmailOutboundMessage): Promise<void> {
      assertValidRecipient(message?.to);
      assertValidSubject(message.subject);
      assertValidBodies(message.text, message.html);
      if (message.replyTo !== undefined && !isValidEmailAddress(message.replyTo)) {
        throw new UziEmailConfigError("Email reply-to must be a single bare validated email address");
      }
      try {
        // Exactly one attempt: no automatic retry, so no silent duplicate.
        await binding.send({
          to: message.to,
          from,
          subject: message.subject,
          ...(message.text !== undefined && { text: message.text }),
          ...(message.html !== undefined && { html: message.html }),
          ...(message.replyTo !== undefined && { replyTo: message.replyTo }),
        });
      } catch (error) {
        // Fail closed with a generic typed error. The underlying message may
        // carry the recipient or sender; it is never surfaced or logged.
        throw new UziEmailDeliveryError(
          "Email delivery failed; the platform did not accept the message",
          safeMachineCode(error),
        );
      }
    },
  };
}