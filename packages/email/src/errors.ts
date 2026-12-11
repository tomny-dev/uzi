/**
 * Failure surfaces for the transactional email module.
 *
 * Configuration errors name the offending option so applications can fix
 * their own setup; delivery errors report that a send was rejected without
 * any message content. Neither error class ever carries recipients, links,
 * tokens or message bodies: verification and recovery emails contain
 * single-use tokens, and these errors are safe to surface to applications
 * and logs.
 */
export class UziEmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UziEmailConfigError";
  }
}

/**
 * Thrown when the injected binding rejects or fails a send. The optional
 * `code` is the platform's own machine code when it provides a string one; it
 * helps diagnose rejections and never contains message content. A delivery
 * error always means the email was not confirmed delivered: callers must not
 * treat a rejection as a delivered message.
 */
export class UziEmailDeliveryError extends Error {
  /** The platform's machine code, when the binding provided a string one. */
  readonly code: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "UziEmailDeliveryError";
    this.code = code;
  }
}