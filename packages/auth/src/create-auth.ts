import type { Auth } from "better-auth";
import { buildUziAuthOptions, type UziAuthConfig } from "./options.js";
import {
  getSession,
  requireSession,
  type UziGetSessionOptions,
  type UziSessionData,
  type UziSessionReader,
} from "./session.js";

/**
 * A Better Auth instance created through {@link createAuth} with the Uzi
 * security defaults enforced, plus request-scoped session helpers bound to it.
 */
export interface UziAuth extends UziSessionReader {
  /** The underlying Better Auth instance (handler, api, $context, ...). */
  readonly auth: Auth;
  /** Mount this on your framework's auth route, exactly like Better Auth's own handler. */
  handler(request: Request): Promise<Response>;
  /** Resolve the request session, or null; authoritative store reads by default. */
  getSession(request: Request | Headers, options?: UziGetSessionOptions): Promise<UziSessionData | null>;
  /** Resolve the request session or throw {@link UziAuthRequiredError}. */
  requireSession(request: Request | Headers, options?: UziGetSessionOptions): Promise<UziSessionData>;
}

/**
 * Create the application's Better Auth instance from an injected, pinned
 * `betterAuth` factory and an app-owned configuration.
 *
 * The factory comes from the application's own better-auth install, so Uzi
 * ships no runtime dependency on Better Auth and UI-only consumers are never
 * affected. Every security-relevant option is either enforced here or
 * explicitly owned by the application (database, secret, trusted origins,
 * email callbacks, providers, plugins); see docs/guides/authentication.md.
 */
export function createAuth(config: UziAuthConfig): UziAuth {
  const options = buildUziAuthOptions(config);
  const auth = config.betterAuth(options);
  const reader: UziSessionReader = {
    api: {
      getSession: (input) => auth.api.getSession(input),
    },
  };
  return {
    ...reader,
    auth,
    handler: (request: Request) => auth.handler(request),
    getSession: (request: Request | Headers, opts?: UziGetSessionOptions) =>
      getSession(auth, request, opts),
    requireSession: (request: Request | Headers, opts?: UziGetSessionOptions) =>
      requireSession(auth, request, opts),
  };
}