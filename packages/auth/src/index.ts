/**
 * Optional server-side authentication for Uzi applications.
 *
 * This module wraps a pinned, verified Better Auth install that the
 * application injects; it ships no runtime dependency on Better Auth and is
 * never imported by the UI entry points. Uzi owns none of the account data:
 * the application owns the database binding, migrations, secrets, email
 * callbacks, provider configuration and every authorization decision.
 *
 * Security defaults enforced by {@link createAuth}:
 * - exact trusted HTTPS origins only; http is allowed exclusively for
 *   loopback development hosts and only with an explicit opt-in
 * - protocol-appropriate secure session cookies
 * - database-stored sessions with no cookie cache by default, so revocation
 *   and expiry take effect immediately
 * - database-backed rate limiting, always enabled
 * - verified-email and password-recovery flows wired to app-owned callbacks
 * - OAuth state stored in the database, state-cookie checks on, provider
 *   tokens encrypted at rest, account linking without different-email merges
 * - password resets revoke the user's existing sessions
 */
export { createAuth, type UziAuth } from "./create-auth.js";
export {
  buildUziAuthOptions,
  type UziAccountOptions,
  type UziAdvancedOptions,
  type UziAuthConfig,
  type UziBetterAuthFactory,
  type UziEmailAndPasswordOptions,
  type UziEmailVerificationOptions,
  type UziRateLimitOptions,
  type UziSessionOptions,
} from "./options.js";
export {
  getSession,
  requireSession,
  type UziGetSessionOptions,
  type UziSessionData,
  type UziSessionReader,
} from "./session.js";
export { UziAuthConfigError, UziAuthRequiredError } from "./errors.js";
export {
  buildTrustedOrigins,
  isLoopbackHost,
  parseTrustedOrigin,
  type TrustedOrigin,
} from "./origins.js";