/**
 * Configuration and input problems detected before a message is composed or
 * sent. These errors name the offending field so applications can fix their
 * own setup; they never echo the offending value, recipient addresses,
 * tokens, links or message bodies.
 */
export class UziEmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UziEmailConfigError";
  }
}

/**
 * Thrown when the environment carries no usable Email Sending binding (or a
 * value that does not structurally match it). The application owns the
 * binding name; the error names it for diagnostics without any message data.
 */
export class MissingEmailBindingError extends Error {
  constructor(name: string) {
    super(`Missing or invalid email binding: ${name}`);
    this.name = "MissingEmailBindingError";
  }
}

/** Why a send attempt did not produce delivery. Kept deliberately coarse:
 * underlying transport errors can contain recipient addresses and message
 * material, so the original message is never copied into this error. */
export type UziEmailSendFailureReason =
  /** The binding's own sender/destination policy rejected the message. */
  | "not_allowed"
  /** The transport failed for any other reason; delivery is unconfirmed. */
  | "transport_failed";

/**
 * Thrown when a send attempt was rejected or failed. A resolved send is the
 * only proof of delivery; this error never claims one. The transport's
 * original error message is intentionally not carried over because it can
 * contain recipients and message material; applications may log this typed
 * error safely.
 */
export class UziEmailSendError extends Error {
  readonly reason: UziEmailSendFailureReason;

  constructor(bindingName: string, reason: UziEmailSendFailureReason) {
    super(
      reason === "not_allowed"
        ? `Email send rejected by binding "${bindingName}": the sender or recipient is not allowed by the binding configuration`
        : `Email send failed through binding "${bindingName}"; delivery is unconfirmed`,
    );
    this.name = "UziEmailSendError";
    this.reason = reason;
  }
}
