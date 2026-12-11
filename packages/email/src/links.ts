import { UziEmailConfigError } from "./errors.js";
import { MAX_URL_LENGTH } from "./validation.js";

/**
 * Hostnames that may keep plain http for local development. Anything else
 * must travel as https so a verification or recovery link (which carries a
 * single-use token) never crosses the network in the clear.
 */
function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

export interface ParseTrustedEmailUrlOptions {
  /**
   * Permit http only for loopback development hosts. Mirrors the auth
   * integration's explicit loopback opt-in; the default rejects every http
   * origin, including loopback.
   */
  allowInsecureLoopback?: boolean;
}

/**
 * Validate a link that will be embedded in an account email. The link
 * carries a single-use token, so only absolute https URLs are trusted by
 * default; http is accepted exclusively for loopback development hosts and
 * only through the explicit opt-in. Credentials in the URL are rejected.
 *
 * The parsed value is never included in any error message: URLs carry
 * tokens, and errors must stay safe to surface and log.
 */
export function parseTrustedEmailUrl(
  value: unknown,
  options: ParseTrustedEmailUrlOptions = {},
): URL {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new UziEmailConfigError("Email link must be a non-empty absolute URL");
  }
  if (value.length > MAX_URL_LENGTH) {
    throw new UziEmailConfigError(`Email link exceeds the ${MAX_URL_LENGTH} character bound`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UziEmailConfigError("Email link must be an absolute URL");
  }
  if (url.username !== "" || url.password !== "") {
    throw new UziEmailConfigError("Email link must not carry credentials");
  }
  if (url.protocol === "https:") {
    return url;
  }
  if (
    url.protocol === "http:" &&
    options.allowInsecureLoopback === true &&
    isLoopbackHostname(url.hostname)
  ) {
    return url;
  }
  throw new UziEmailConfigError(
    "Email link must be an absolute https URL (loopback http only with the explicit development opt-in)",
  );
}