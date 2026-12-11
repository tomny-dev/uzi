import { UziEmailConfigError } from "./errors.js";

/** Bounds for every value this module interpolates into a message. Inputs
 * beyond these limits are rejected before anything is composed or sent. */
export const EMAIL_ADDRESS_MAX_LENGTH = 254;
export const EMAIL_LOCAL_PART_MAX_LENGTH = 64;
export const EMAIL_SUBJECT_MAX_LENGTH = 512;
export const EMAIL_TEXT_MAX_LENGTH = 256 * 1024;
export const EMAIL_HTML_MAX_LENGTH = 256 * 1024;
export const EMAIL_URL_MAX_LENGTH = 2000;
export const EMAIL_BRANDING_NAME_MAX_LENGTH = 100;
export const EMAIL_LOGO_URL_MAX_LENGTH = 500;
export const EMAIL_HEADER_MAX_COUNT = 8;
export const EMAIL_HEADER_NAME_MAX_LENGTH = 128;
export const EMAIL_HEADER_VALUE_MAX_LENGTH = 512;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const LOOPBACK_IPV4 = /^127(\.\d{1,3}){3}$/;
// Printable-ASCII atom forms only. Comma, semicolon, angle brackets, quotes,
// whitespace and control characters are excluded so no value can break out
// of its structured email header field.
const ADDRESS_LOCAL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const ADDRESS_DOMAIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const ACCENT_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** True for hostnames that resolve to the local machine only. */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOOPBACK_HOSTS.has(host) || LOOPBACK_IPV4.test(host);
}

/**
 * Structural email-address validation: bounded length, printable ASCII, no
 * whitespace or header-breaking characters, exactly one `@`, a bounded local
 * part and a dotted domain. This is a safety bound, not full RFC 5322
 * parsing; the binding's own policy remains the delivery authority.
 */
export function isValidEmailAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 3 || value.length > EMAIL_ADDRESS_MAX_LENGTH) return false;
  const at = value.indexOf("@");
  if (at <= 0 || value.indexOf("@", at + 1) !== -1) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > EMAIL_LOCAL_PART_MAX_LENGTH || !ADDRESS_LOCAL.test(local)) return false;
  return ADDRESS_DOMAIN.test(domain);
}

/** Validate one email address; the error names the field and never echoes
 * the value, so configuration errors are safe to surface and to log. */
export function requireValidEmailAddress(value: unknown, field: string): string {
  if (!isValidEmailAddress(value)) {
    throw new UziEmailConfigError(`${field} must be a valid email address of at most ${EMAIL_ADDRESS_MAX_LENGTH} characters`);
  }
  return value;
}

export interface SafeUrlOptions {
  /** Allow plain http, but only for loopback development hosts. */
  allowInsecureLoopback?: boolean;
}

/**
 * Validate one URL for embedding into an outgoing message: bounded length,
 * absolute http(s), no embedded credentials and no control characters. Only
 * HTTPS is trusted in general; plain http is accepted only for loopback hosts
 * and only with an explicit opt-in, matching the auth module's origin rule.
 * The error names the field and never echoes the value.
 */
export function parseSafeEmailUrl(value: unknown, field: string, options: SafeUrlOptions = {}): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new UziEmailConfigError(`${field} must be a non-empty URL string`);
  }
  if (value.length > EMAIL_URL_MAX_LENGTH || /[\x00-\x1f\x7f\s]/.test(value)) {
    throw new UziEmailConfigError(`${field} must be at most ${EMAIL_URL_MAX_LENGTH} characters with no whitespace or control characters`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UziEmailConfigError(`${field} is not a valid absolute URL`);
  }
  if (url.username !== "" || url.password !== "") {
    throw new UziEmailConfigError(`${field} must not contain embedded credentials`);
  }
  if (url.protocol !== "https:") {
    if (url.protocol !== "http:" || !isLoopbackHost(url.hostname) || options.allowInsecureLoopback !== true) {
      throw new UziEmailConfigError(
        `${field} must use https; only loopback http is permitted for development and only with allowInsecureLoopback`,
      );
    }
  }
  return url.toString();
}

/**
 * App-owned email branding. Everything is optional; the templates fall back
 * to neutral defaults. Values are validated and bounded; unknown fields are
 * ignored, never rendered.
 */
export interface UziEmailBranding {
  /** Display name of the application, used in copy and the subject. */
  appName?: string;
  /** Support address shown in the footer; never used as an implicit sender. */
  supportEmail?: string;
  /** HTTPS logo URL; rendered with the application name as accessible text. */
  logoUrl?: string;
  /** Accent color as `#rgb`, `#rrggbb` or `#rrggbbaa`. */
  accentColor?: string;
}

/** Validate branding without echoing any value into the error. */
export function validateBranding(branding: UziEmailBranding | undefined): void {
  if (branding === undefined) return;
  if (branding.appName !== undefined) {
    if (
      typeof branding.appName !== "string" ||
      branding.appName.trim() === "" ||
      branding.appName.length > EMAIL_BRANDING_NAME_MAX_LENGTH ||
      /[\x00-\x1f\x7f]/.test(branding.appName)
    ) {
      throw new UziEmailConfigError(
        `branding.appName must be a non-empty name of at most ${EMAIL_BRANDING_NAME_MAX_LENGTH} characters without control characters`,
      );
    }
  }
  if (branding.supportEmail !== undefined) {
    requireValidEmailAddress(branding.supportEmail, "branding.supportEmail");
  }
  if (branding.logoUrl !== undefined) {
    if (typeof branding.logoUrl !== "string" || branding.logoUrl.length > EMAIL_LOGO_URL_MAX_LENGTH) {
      throw new UziEmailConfigError(
        `branding.logoUrl must be at most ${EMAIL_LOGO_URL_MAX_LENGTH} characters`,
      );
    }
    parseSafeEmailUrl(branding.logoUrl, "branding.logoUrl");
  }
  if (branding.accentColor !== undefined) {
    if (typeof branding.accentColor !== "string" || !ACCENT_COLOR.test(branding.accentColor)) {
      throw new UziEmailConfigError("branding.accentColor must be a hex color such as #0f62fe");
    }
  }
}