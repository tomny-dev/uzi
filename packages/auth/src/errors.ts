/**
 * Configuration problems detected while assembling a Better Auth instance.
 * These errors name the offending option so applications can fix their own
 * setup; they never contain secrets or credential material.
 */
export class UziAuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UziAuthConfigError";
  }
}

/**
 * Thrown by `requireSession` when a request carries no valid session.
 * Applications map this to their own 401/redirect response; the status code
 * is a convenience hint, not an authorization decision.
 */
export class UziAuthRequiredError extends Error {
  readonly statusCode = 401;

  constructor(message = "Authentication is required") {
    super(message);
    this.name = "UziAuthRequiredError";
  }
}