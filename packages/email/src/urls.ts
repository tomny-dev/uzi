import { UziEmailConfigError } from "./errors.js";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const LOOPBACK_IPV4 = /^127(\.\d{1,3}){3}$/;

/** True for hostnames that resolve to the local machine only. */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOOPBACK_HOSTS.has(host) || LOOPBACK_IPV4.test(host);
}

export interface TrustedEmailOrigin {
  /** Canonical origin, e.g. "https://app.example.com". */
  origin: string;
  /** True when the origin is served over HTTPS. */
  secure: boolean;
}

interface ParseOriginOptions {
  /** Allow plain HTTP, but only for loopback development hosts. */
  allowInsecureLoopback?: boolean;
  field: string;
}

/**
 * Parse and canonicalize one exact trusted origin for email links.
 *
 * The origin must be a single `scheme://host[:port]` with no path, query,
 * fragment, credentials or wildcard. Only HTTPS is trusted in general; plain
 * HTTP is accepted only for loopback hosts and only with the explicit
 * `allowInsecureLoopback` opt-in, matching the auth module's rules. Error
 * messages never echo the parsed value: callers pass configuration origins
 * here, not token-bearing links.
 */
export function parseTrustedEmailOrigin(
  value: unknown,
  options: ParseOriginOptions,
): TrustedEmailOrigin {
  const { field, allowInsecureLoopback } = options;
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
  const hasExtra =
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== "";
  if (hasExtra) {
    throw new UziEmailConfigError(
      `${field} must be an exact origin without path, query, fragment or credentials`,
    );
  }
  const protocol = url.protocol;
  const secure = protocol === "https:";
  if (!secure) {
    if (protocol !== "http:") {
      throw new UziEmailConfigError(
        `${field} must use https; only loopback http is permitted for development`,
      );
    }
    if (!isLoopbackHost(url.hostname)) {
      throw new UziEmailConfigError(
        `${field} uses http on a non-loopback host; plain http is only allowed for loopback development`,
      );
    }
    if (allowInsecureLoopback !== true) {
      throw new UziEmailConfigError(
        `${field} uses http on loopback; set allowInsecureLoopback to accept http development origins`,
      );
    }
  }
  return { origin: url.origin, secure };
}

export interface TrustedEmailUrlOptions {
  /** Exact origins a message link may point at; at least one is required. */
  allowedOrigins: readonly string[];
  /** Allow plain HTTP, but only for loopback development hosts. */
  allowInsecureLoopback?: boolean;
  field?: string;
}

/**
 * Validate a message link (a verification or password-reset URL) before it
 * is embedded in an email: it must be an absolute https URL — loopback http
 * only with the explicit development opt-in — with no embedded credentials,
 * and its exact origin must be in the application's trusted allowlist.
 *
 * The URL carries single-use tokens, so no error message ever echoes it;
 * applications see the field name and the trusted-origin rule only.
 */
export function assertTrustedEmailUrl(
  value: unknown,
  options: TrustedEmailUrlOptions,
): string {
  const field = options.field ?? "email link";
  if (typeof value !== "string" || value.trim() === "") {
    throw new UziEmailConfigError(`${field} must be a non-empty absolute URL string`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // Never echo the value: the link can carry a single-use token.
    throw new UziEmailConfigError(`${field} is not a valid absolute URL; the message was not sent`);
  }
  if (url.username !== "" || url.password !== "") {
    throw new UziEmailConfigError(
      `${field} must not embed credentials; the message was not sent`,
    );
  }
  const parsed = parseTrustedEmailOrigin(url.origin, {
    field: `${field} origin`,
    allowInsecureLoopback: options.allowInsecureLoopback,
  });
  const allowed = new Set<string>();
  for (const entry of options.allowedOrigins) {
    allowed.add(parseTrustedEmailOrigin(entry, { field: "allowedOrigins entry" }).origin);
  }
  if (!allowed.has(parsed.origin)) {
    throw new UziEmailConfigError(
      `${field} points at an origin outside the trusted allowlist; the message was not sent`,
    );
  }
  return url.toString();
}