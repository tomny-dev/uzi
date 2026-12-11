import { UziEmailConfigError } from "./errors.js";
import { MAX_URL_LENGTH } from "./validation.js";

/**
 * Hostnames that may keep plain http for local development. The unspecified
 * `0.0.0.0` address is not a usable destination and stays rejected; anything
 * else must travel as https so a verification or recovery link (which carries
 * a single-use token) never crosses the network in the clear.
 */
function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host === "::1" ||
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
  /**
   * Optional application-owned allowlist of exact trusted origins. When
   * configured, every validated link (action links and support links alike)
   * must point at one of these origins; entries are normalized and matched
   * by exact origin, port included. When absent, the https-only rule with
   * the explicit loopback opt-in is the whole contract.
   */
  trustedOrigins?: readonly string[];
}

/** A normalized exact trusted origin. */
export interface TrustedEmailOrigin {
  /** Canonical origin, for example `https://app.example.com:8443`. */
  origin: string;
  /** True when the origin is served over https. */
  secure: boolean;
}

export interface ParseTrustedEmailOriginOptions {
  allowInsecureLoopback?: boolean;
  /** Field name for actionable errors; configured origins are not secret. */
  field?: string;
}

/**
 * Parse and canonicalize one exact trusted origin from configuration.
 *
 * The value must be a single `scheme://host[:port]` with no path, query,
 * fragment, credentials or wildcard. Only https origins are trusted in
 * general; plain http is accepted only for loopback hosts and only with the
 * explicit `allowInsecureLoopback` opt-in, matching the link rule. The
 * canonical `origin` keeps a non-default port significant, so exact origin
 * matching includes the port.
 */
export function parseTrustedEmailOrigin(
  value: unknown,
  options: ParseTrustedEmailOriginOptions = {},
): TrustedEmailOrigin {
  const field = options.field ?? "trusted origin";
  if (typeof value !== "string" || value.trim() === "") {
    throw new UziEmailConfigError(`${field} must be a non-empty origin string`);
  }
  const trimmed = value.trim();
  if (/[*?]/.test(trimmed)) {
    throw new UziEmailConfigError(
      `${field} must be an exact origin; wildcards are not allowed`,
    );
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new UziEmailConfigError(`${field} is not a valid absolute URL`);
  }
  if (
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new UziEmailConfigError(
      `${field} must be an exact origin without path, query, fragment or credentials`,
    );
  }
  const secure = url.protocol === "https:";
  if (!secure) {
    if (url.protocol !== "http:") {
      throw new UziEmailConfigError(
        `${field} must use https; only loopback http is permitted for development`,
      );
    }
    if (!isLoopbackHostname(url.hostname)) {
      throw new UziEmailConfigError(
        `${field} uses http on a non-loopback host; plain http is only allowed for loopback development`,
      );
    }
    if (options.allowInsecureLoopback !== true) {
      throw new UziEmailConfigError(
        `${field} uses http on loopback; set allowInsecureLoopback to accept http development origins`,
      );
    }
  }
  return { origin: url.origin, secure };
}

/** Normalize a configured allowlist, rejecting empty or invalid entries. */
function parseTrustedOriginAllowlist(
  trustedOrigins: readonly string[],
  options: ParseTrustedEmailUrlOptions,
): Set<string> {
  if (trustedOrigins.length === 0) {
    throw new UziEmailConfigError(
      "trustedOrigins must not be empty when configured; omit it to rely on the https-only rule",
    );
  }
  const allowed = new Set<string>();
  for (const entry of trustedOrigins) {
    allowed.add(
      parseTrustedEmailOrigin(entry, {
        field: "trustedOrigins entry",
        allowInsecureLoopback: options.allowInsecureLoopback,
      }).origin,
    );
  }
  return allowed;
}

/**
 * Validate a link that will be embedded in an account email. The link
 * carries a single-use token, so only absolute https URLs are trusted by
 * default; http is accepted exclusively for loopback development hosts and
 * only through the explicit opt-in. Credentials in the URL are rejected.
 * When a `trustedOrigins` allowlist is configured, the link's exact origin
 * (port included) must be in it.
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
    // Fall through to the allowlist check below.
  } else if (
    url.protocol === "http:" &&
    options.allowInsecureLoopback === true &&
    isLoopbackHostname(url.hostname)
  ) {
    // Loopback http development link.
  } else {
    throw new UziEmailConfigError(
      "Email link must be an absolute https URL (loopback http only with the explicit development opt-in)",
    );
  }
  if (options.trustedOrigins !== undefined) {
    const allowed = parseTrustedOriginAllowlist(options.trustedOrigins, options);
    if (!allowed.has(url.origin)) {
      throw new UziEmailConfigError(
        "Email link points outside the configured trusted origins; the message was not sent",
      );
    }
  }
  return url;
}