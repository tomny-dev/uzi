import { UziEmailConfigError } from "./errors.js";

/**
 * A bare, validated email address: no display name, brackets, angle brackets,
 * comma-separated lists or embedded whitespace. The same validation guards
 * senders and recipients so neither surface can smuggle extra addresses or
 * header material through a single field.
 */
const EMAIL_ADDRESS_PATTERN =
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

/** RFC 5321's largest permitted address, used as the hard input bound. */
export const MAX_EMAIL_ADDRESS_LENGTH = 254;

/** Bounds for message fields, so a caller bug cannot push unbounded input
 * into the platform binding or a rendered template. */
export const MAX_SUBJECT_LENGTH = 256;
export const MAX_TEXT_LENGTH = 100_000;
export const MAX_HTML_LENGTH = 250_000;

/** Bounds for branding and link inputs rendered into templates. */
export const MAX_APP_NAME_LENGTH = 100;
export const MAX_URL_LENGTH = 2048;

/** True when the value is a bare validated email address within bounds. */
export function isValidEmailAddress(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_EMAIL_ADDRESS_LENGTH &&
    EMAIL_ADDRESS_PATTERN.test(value)
  );
}

/**
 * True when the configured sender is a bare validated address. Senders stay
 * app-owned; pair the binding's own allowlist (for example the Cloudflare
 * `allowed_sender_addresses` configuration) with this validation.
 */
export function isValidEmailSender(value: unknown): value is string {
  return isValidEmailAddress(value);
}

/** Reject CR/LF and NUL in header-like fields so no value can inject extra
 * headers into the assembled message. */
function assertNoHeaderInjection(field: string, value: string): void {
  // eslint-disable-next-line no-control-regex
  if (/[\r\n\0]/.test(value)) {
    throw new UziEmailConfigError(`${field} must not contain line breaks or NUL characters`);
  }
}

/** Validate a recipient address without ever echoing it into an error. */
export function assertValidRecipient(value: unknown): void {
  if (!isValidEmailAddress(value)) {
    throw new UziEmailConfigError(
      "Email recipient must be a single bare validated email address",
    );
  }
  assertNoHeaderInjection("Email recipient", value);
}

/** Validate the app-owned sender address at transport construction time. */
export function assertValidSender(value: unknown): void {
  if (!isValidEmailSender(value)) {
    throw new UziEmailConfigError(
      "Email sender must be a single bare validated email address",
    );
  }
  assertNoHeaderInjection("Email sender", value);
}

/** Validate a non-empty bounded subject line. */
export function assertValidSubject(value: unknown): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new UziEmailConfigError("Email subject must be a non-empty string");
  }
  if (value.length > MAX_SUBJECT_LENGTH) {
    throw new UziEmailConfigError(`Email subject exceeds the ${MAX_SUBJECT_LENGTH} character bound`);
  }
  assertNoHeaderInjection("Email subject", value);
}

/** Validate an optional body field against its length bound. */
function assertBoundedBody(field: string, value: unknown, max: number): void {
  if (value === undefined) return;
  if (typeof value !== "string") {
    throw new UziEmailConfigError(`Email ${field} must be a string when provided`);
  }
  if (value.length > max) {
    throw new UziEmailConfigError(`Email ${field} exceeds the ${max} character bound`);
  }
}

/** Validate the plain-text and HTML bodies of one message. At least one must
 * be present, since the platform requires a renderable body. */
export function assertValidBodies(text: unknown, html: unknown): void {
  if (text === undefined && html === undefined) {
    throw new UziEmailConfigError("Email requires a text body, an HTML body, or both");
  }
  assertBoundedBody("text body", text, MAX_TEXT_LENGTH);
  assertBoundedBody("HTML body", html, MAX_HTML_LENGTH);
}