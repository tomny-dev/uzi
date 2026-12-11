import {
  EMAIL_HEADER_MAX_COUNT,
  EMAIL_HEADER_NAME_MAX_LENGTH,
  EMAIL_HEADER_VALUE_MAX_LENGTH,
  EMAIL_HTML_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  EMAIL_TEXT_MAX_LENGTH,
  parseSafeEmailUrl,
  requireValidEmailAddress,
  validateBranding,
  type UziEmailBranding,
  type SafeUrlOptions,
} from "./config.js";
import { UziEmailConfigError, UziEmailSendError } from "./errors.js";
import { renderPasswordResetEmail, renderVerificationEmail } from "./templates.js";
import type { UziEmailTransport } from "./transport.js";

/**
 * Sender configuration. The application owns the transport (its native
 * Cloudflare Email Sending binding), the verified sender address, the brand
 * and every URL; nothing here is inferred from Uzi.
 */
export interface UziEmailSenderConfig {
  /** The injected transport: normally the app's `send_email` binding,
   * resolved with `requireEmailBinding`. */
  transport: UziEmailTransport;
  /** The application's verified sender address. */
  from: string;
  /** Optional application-owned reply-to address. */
  replyTo?: string;
  /** App-owned branding for the shared templates. */
  branding?: UziEmailBranding;
  /** Explicitly accept loopback http action URLs for local development,
   * mirroring the auth module's origin opt-in. */
  allowInsecureLoopback?: boolean;
  /** Binding name reported by typed send failures; defaults to a generic
   * label when the transport was injected directly. */
  bindingName?: string;
}

/** Resolved only when the transport accepted the message. A rejection is
 * never reported as delivery. */
export interface UziEmailSendResult {
  readonly delivered: true;
}

/** One fully composed outbound message. */
export interface UziOutboundEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  headers?: Readonly<Record<string, string>>;
}

/** A template-driven account action (verification or password reset). */
export interface UziEmailActionInput {
  to: string;
  /** The action URL produced by the application's auth library. */
  url: string;
  name?: string | null;
}

/**
 * A validated, single-attempt transactional email sender. Every send makes
 * exactly one transport call: there is no retry, no queueing and no duplicate
 * send anywhere in this module. This module never logs recipients, tokens,
 * links or message bodies; typed failures are safe to log.
 */
export interface UziEmailSender {
  /** Validate and send one fully composed message. */
  sendMessage(input: UziOutboundEmailInput): Promise<UziEmailSendResult>;
  /** Render the shared verification template and send it once. */
  sendVerificationEmail(input: UziEmailActionInput): Promise<UziEmailSendResult>;
  /** Render the shared password-reset template and send it once. */
  sendPasswordResetEmail(input: UziEmailActionInput): Promise<UziEmailSendResult>;
}

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+\-.^_`|~]+$/;
const HEADER_VALUE = /^[\x20-\x7e]*$/;

function validateHeaders(headers: Readonly<Record<string, string>> | undefined): void {
  if (headers === undefined) return;
  const entries = Object.entries(headers);
  if (entries.length > EMAIL_HEADER_MAX_COUNT) {
    throw new UziEmailConfigError(`message.headers must carry at most ${EMAIL_HEADER_MAX_COUNT} entries`);
  }
  for (const [name, value] of entries) {
    if (!HEADER_NAME.test(name) || name.length > EMAIL_HEADER_NAME_MAX_LENGTH) {
      throw new UziEmailConfigError(
        `message.headers names must be header-token strings of at most ${EMAIL_HEADER_NAME_MAX_LENGTH} characters`,
      );
    }
    if (typeof value !== "string" || !HEADER_VALUE.test(value) || value.length > EMAIL_HEADER_VALUE_MAX_LENGTH) {
      throw new UziEmailConfigError(
        `message.headers values must be printable ASCII of at most ${EMAIL_HEADER_VALUE_MAX_LENGTH} characters`,
      );
    }
  }
}

/** Validate one fully composed message against the shared bounds. */
function validateOutbound(input: UziOutboundEmailInput): void {
  requireValidEmailAddress(input.to, "message.to");
  if (input.replyTo !== undefined) {
    requireValidEmailAddress(input.replyTo, "message.replyTo");
  }
  if (
    typeof input.subject !== "string" ||
    input.subject.trim() === "" ||
    input.subject.length > EMAIL_SUBJECT_MAX_LENGTH ||
    /[\x00-\x1f\x7f]/.test(input.subject)
  ) {
    throw new UziEmailConfigError(
      `message.subject must be a non-empty subject of at most ${EMAIL_SUBJECT_MAX_LENGTH} characters without control characters`,
    );
  }
  if (typeof input.text !== "string" || input.text.length > EMAIL_TEXT_MAX_LENGTH) {
    throw new UziEmailConfigError(`message.text must be a string of at most ${EMAIL_TEXT_MAX_LENGTH} characters`);
  }
  if (typeof input.html !== "string" || input.html.length > EMAIL_HTML_MAX_LENGTH) {
    throw new UziEmailConfigError(`message.html must be a string of at most ${EMAIL_HTML_MAX_LENGTH} characters`);
  }
  validateHeaders(input.headers);
}

function classifyTransportFailure(error: unknown, bindingLabel: string): UziEmailSendError {
  // Underlying transport errors can quote recipient addresses and message
  // material, so only a coarse category is copied into the typed error.
  const message = error instanceof Error ? error.message : String(error ?? "");
  return new UziEmailSendError(
    bindingLabel,
    /not allowed/i.test(message) ? "not_allowed" : "transport_failed",
  );
}

/**
 * Create the application's transactional email sender from an injected typed
 * transport and app-owned configuration. Sender, branding and URL policy are
 * validated up front; every send is bounded and single-attempt.
 */
export function createUziEmailSender(config: UziEmailSenderConfig): UziEmailSender {
  if (!config || typeof config !== "object") {
    throw new UziEmailConfigError("createUziEmailSender requires a configuration object");
  }
  const transport = config.transport;
  if (!transport || typeof transport !== "object" || typeof transport.send !== "function") {
    throw new UziEmailConfigError(
      "createUziEmailSender requires an injected transport with a send method (use requireEmailBinding for your Email Sending binding)",
    );
  }
  requireValidEmailAddress(config.from, "from");
  if (config.replyTo !== undefined) {
    requireValidEmailAddress(config.replyTo, "replyTo");
  }
  validateBranding(config.branding);
  if (config.allowInsecureLoopback !== undefined && typeof config.allowInsecureLoopback !== "boolean") {
    throw new UziEmailConfigError("allowInsecureLoopback must be a boolean");
  }
  let bindingLabel = "injected transport";
  if (config.bindingName !== undefined) {
    if (
      typeof config.bindingName !== "string" ||
      config.bindingName.trim() === "" ||
      config.bindingName.length > 64 ||
      /[\x00-\x1f\x7f]/.test(config.bindingName)
    ) {
      throw new UziEmailConfigError("bindingName must be a non-empty label of at most 64 characters without control characters");
    }
    bindingLabel = config.bindingName;
  }
  const urlOptions: SafeUrlOptions = { allowInsecureLoopback: config.allowInsecureLoopback };

  async function sendMessage(input: UziOutboundEmailInput): Promise<UziEmailSendResult> {
    validateOutbound(input);
    try {
      // Exactly one transport call: no retry, no fallback, no duplicate.
      const replyTo = input.replyTo ?? config.replyTo;
      await transport.send({
        to: input.to,
        from: config.from,
        subject: input.subject,
        text: input.text,
        html: input.html,
        ...(replyTo !== undefined && { replyTo }),
        ...(input.headers !== undefined && { headers: input.headers }),
      });
    } catch (error) {
      if (error instanceof UziEmailSendError || error instanceof UziEmailConfigError) {
        throw error;
      }
      throw classifyTransportFailure(error, bindingLabel);
    }
    return { delivered: true };
  }

  function validateAction(input: UziEmailActionInput): string {
    requireValidEmailAddress(input.to, "to");
    return parseSafeEmailUrl(input.url, "url", urlOptions);
  }

  return {
    sendMessage,
    async sendVerificationEmail(input: UziEmailActionInput): Promise<UziEmailSendResult> {
      const url = validateAction(input);
      const rendered = renderVerificationEmail({
        url,
        name: input.name,
        branding: config.branding,
      });
      return sendMessage({
        to: input.to,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });
    },
    async sendPasswordResetEmail(input: UziEmailActionInput): Promise<UziEmailSendResult> {
      const url = validateAction(input);
      const rendered = renderPasswordResetEmail({
        url,
        name: input.name,
        branding: config.branding,
      });
      return sendMessage({
        to: input.to,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });
    },
  };
}