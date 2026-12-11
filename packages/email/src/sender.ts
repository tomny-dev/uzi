import { UziEmailConfigError } from "./errors.js";

/**
 * A bare, validated email address: no display name, brackets or lists. This
 * matches the sender discipline of the native Cloudflare Email Sending
 * binding, which restricts sending to explicitly allowlisted addresses.
 */
const EMAIL_ADDRESS_PATTERN =
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

/** Longest address accepted; 254 is the practical maximum per RFC 5321. */
export const MAX_EMAIL_ADDRESS_LENGTH = 254;

/** True when the value is a bare, validated email address. */
export function isValidEmailSender(value: string): boolean {
  return value.length <= MAX_EMAIL_ADDRESS_LENGTH && EMAIL_ADDRESS_PATTERN.test(value);
}

/**
 * Validate one sender or recipient address and return it unchanged. Only a
 * bare address is accepted: no display name, angle brackets, comments or
 * address lists. Errors name the field but never echo the address value, so
 * recipients never reach logs through error paths.
 */
export function parseEmailSender(value: unknown, field: string): string {
  if (typeof value !== "string" || value === "") {
    throw new UziEmailConfigError(`${field} must be a non-empty email address string`);
  }
  const trimmed = value.trim();
  if (trimmed !== value) {
    throw new UziEmailConfigError(`${field} must not have leading or trailing whitespace`);
  }
  if (!isValidEmailSender(trimmed)) {
    throw new UziEmailConfigError(
      `${field} must be a bare validated email address (no display name, brackets or lists)`,
    );
  }
  return trimmed;
}