import { UziAuthRequiredError } from "./errors.js";
import type { Session, User } from "better-auth";

/** A validated session pair as returned by Better Auth's getSession endpoint. */
export interface UziSessionData {
  session: Session;
  user: User;
}

export interface UziGetSessionOptions {
  /**
   * Read authoritatively from the server-side session store instead of any
   * cookie cache. Defaults to true so revoked or expired sessions never
   * authorize a request.
   */
  disableCookieCache?: boolean;
  /** Skip the automatic session-expiry refresh sliding window. */
  disableRefresh?: boolean;
}

/**
 * The minimal surface {@link getSession} and {@link requireSession} need.
 * Any Better Auth instance (including one built directly with
 * {@link buildUziAuthOptions}) satisfies it.
 */
export interface UziSessionReader {
  api: {
    getSession(input: {
      headers: Headers;
      query?: { disableCookieCache?: boolean; disableRefresh?: boolean };
    }): Promise<unknown>;
  };
}

function toHeaders(source: Request | Headers): Headers {
  return "headers" in source ? source.headers : source;
}

/**
 * Resolve the request's session, or null when the request is unauthenticated,
 * the session expired, or the session was revoked. Reads are authoritative by
 * default: the session store decides, not a cached cookie.
 */
export async function getSession(
  auth: UziSessionReader,
  request: Request | Headers,
  options: UziGetSessionOptions = {},
): Promise<UziSessionData | null> {
  const result = await auth.api.getSession({
    headers: toHeaders(request),
    query: {
      disableCookieCache: options.disableCookieCache ?? true,
      ...(options.disableRefresh !== undefined && { disableRefresh: options.disableRefresh }),
    },
  });
  if (result === null || result === undefined) return null;
  return result as UziSessionData;
}

/**
 * Resolve the request's session or throw {@link UziAuthRequiredError}.
 * Applications map the error to their own 401 or redirect; authorization
 * decisions beyond authentication remain app-owned.
 */
export async function requireSession(
  auth: UziSessionReader,
  request: Request | Headers,
  options: UziGetSessionOptions = {},
): Promise<UziSessionData> {
  const result = await getSession(auth, request, options);
  if (result === null) throw new UziAuthRequiredError();
  return result;
}