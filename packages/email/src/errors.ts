/**
 * Configuration problems detected while assembling an email transport or
 * template. These errors name the offending configuration surface so the
 * application can fix its own setup; they never contain recipient addresses,
 * message bodies, verification or recovery links, or any other sensitive
 * value carried by the message.
 */
export class UziEmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UziEmailConfigError";
  }
}

/**
 * A delivery the platform rejected or failed to accept. The original binding
 * error is never wrapped or surfaced: its message may carry the recipient or
 * sender address. Only a safe platform machine code (when the binding exposes
 * one as a short token string) is preserved, for diagnosis without leakage.
 *
 * A resolved `send` means the platform accepted the message for delivery; it
 * is not proof the recipient received it. A rejected send always throws this
 * error and is never reported as delivered.
 */
export class UziEmailDeliveryError extends Error {
  /** Optional platform machine code, restricted to a safe token shape. */
  readonly code: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "UziEmailDeliveryError";
    this.code = code;
  }
}