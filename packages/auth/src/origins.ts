import { UziAuthConfigError } from "./errors.js";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const LOOPBACK_IPV4 = /^127(\.\d{1,3}){3}$/;

/** True for hostnames that resolve to the local machine only. */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOOPBACK_HOSTS.has(host) || LOOPBACK_IPV4.test(host);
}

export interface TrustedOrigin {
  /** Canonical origin, e.g. "https://app.example.com". */
  origin: string;
  /** True when the origin is served over HTTPS. */
  secure: boolean;
}

interface ParseOptions {
  /** Allow plain HTTP, but only for loopback development hosts. */
  allowInsecureLoopback?: boolean;
  field: string;
}

/**
 * Parse and canonicalize one exact trusted origin.
 *
 * The origin must be a single `scheme://host[:port]` with no path, query,
 * fragment, credentials or wildcard. Only HTTPS is trusted in general; plain
 * HTTP is accepted only for loopback hosts and only when the application
 * explicitly opts in with `allowInsecureLoopback`. This is the strict,
 * exact-match enforcement the auth module promises — Better Auth's own
 * wildcard/pattern support is intentionally not exposed here.
 */
export function parseTrustedOrigin(value: unknown, options: ParseOptions): TrustedOrigin {
  const { field, allowInsecureLoopback } = options;
  if (typeof value !== "string" || value.trim() === "") {
    throw new UziAuthConfigError(`${field} must be a non-empty origin string`);
  }
  const trimmed = value.trim();
  if (/[*?]/.test(trimmed)) {
    throw new UziAuthConfigError(
      `${field} must be an exact origin; wildcards are not allowed (got "${trimmed}")`,
    );
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new UziAuthConfigError(`${field} is not a valid absolute URL (got "${trimmed}")`);
  }
  // An exact origin has no path, query, fragment or embedded credentials.
  const hasExtra = url.pathname !== "/" || url.search !== "" || url.hash !== "" ||
    url.username !== "" || url.password !== "";
  if (hasExtra) {
    throw new UziAuthConfigError(
      `${field} must be an exact origin without path, query, fragment or credentials (got "${trimmed}")`,
    );
  }
  const protocol = url.protocol; // includes the trailing ":"
  const secure = protocol === "https:";
  if (!secure) {
    if (protocol !== "http:") {
      throw new UziAuthConfigError(
        `${field} must use https; only loopback http is permitted for development (got "${trimmed}")`,
      );
    }
    if (!isLoopbackHost(url.hostname)) {
      throw new UziAuthConfigError(
        `${field} uses http on a non-loopback host ("${url.hostname}"); plain http is only allowed for loopback development`,
      );
    }
    if (allowInsecureLoopback !== true) {
      throw new UziAuthConfigError(
        `${field} uses http on loopback; set allowInsecureLoopback to accept http development origins`,
      );
    }
  }
  return { origin: url.origin, secure };
}

/**
 * Build the exact trusted-origin list from the application's base URL and any
 * additional origins it supplies. The base URL origin is always trusted and
 * always first. Duplicates are collapsed while preserving order.
 */
export function buildTrustedOrigins(
  baseURL: string,
  additionalOrigins: readonly string[] | undefined,
  options: { allowInsecureLoopback?: boolean } = {},
): { trustedOrigins: string[]; secure: boolean } {
  const base = parseTrustedOrigin(baseURL, { ...options, field: "baseURL" });
  const origins: string[] = [base.origin];
  for (const value of additionalOrigins ?? []) {
    // parseTrustedOrigin already restricts http to loopback hosts and to the
    // explicit development opt-in, so any accepted additional origin is
    // https or loopback http development.
    const parsed = parseTrustedOrigin(value, { ...options, field: "trustedOrigins" });
    if (!origins.includes(parsed.origin)) origins.push(parsed.origin);
  }
  // Cookie security follows the application's own base URL: https origins get
  // Secure cookies; the loopback http development base is the only exception.
  return { trustedOrigins: origins, secure: base.secure };
}