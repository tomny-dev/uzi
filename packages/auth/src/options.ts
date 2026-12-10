import type { BetterAuthOptions } from "better-auth";
import { UziAuthConfigError } from "./errors.js";
import { buildTrustedOrigins, parseTrustedOrigin } from "./origins.js";

/**
 * The `betterAuth` factory of the application's own pinned Better Auth
 * install, injected into {@link createAuth}. Uzi never imports Better Auth at
 * runtime, so UI-only consumers are never required to install it.
 */
export type UziBetterAuthFactory = typeof import("better-auth").betterAuth;

type BetterAuthSessionOptions = NonNullable<BetterAuthOptions["session"]>;
type BetterAuthRateLimit = NonNullable<BetterAuthOptions["rateLimit"]>;
type BetterAuthAccount = NonNullable<BetterAuthOptions["account"]>;
type BetterAuthAccountLinking = NonNullable<BetterAuthAccount["accountLinking"]>;
type BetterAuthAdvancedOptions = NonNullable<BetterAuthOptions["advanced"]>;
type BetterAuthEmailAndPassword = NonNullable<BetterAuthOptions["emailAndPassword"]>;
type BetterAuthEmailVerification = NonNullable<BetterAuthOptions["emailVerification"]>;

/**
 * Session settings the application may tune. Server-side session storage is
 * enforced and the cookie cache is disabled so revocation and expiry take
 * effect immediately.
 */
export type UziSessionOptions = Omit<BetterAuthSessionOptions, "storeSessionInDatabase" | "cookieCache">;

/**
 * Rate-limit tuning. Limiting is always enabled and always stored in the
 * application's database; `storage`, `enabled` and `customStorage` cannot be
 * weakened through this module.
 */
export type UziRateLimitOptions = Omit<
  BetterAuthRateLimit,
  "storage" | "enabled" | "customStorage"
>;

/**
 * Account settings with the OAuth-state and token-at-rest safety keys
 * enforced by {@link buildUziAuthOptions}. Account linking stays disabled
 * unless the application enables it explicitly; implicit linking of accounts
 * with different emails is never allowed.
 */
export type UziAccountOptions = Omit<
  BetterAuthAccount,
  "skipStateCookieCheck" | "storeStateStrategy" | "encryptOAuthTokens" | "storeAccountCookie" | "accountLinking"
> & {
  accountLinking?: Omit<BetterAuthAccountLinking, "allowDifferentEmails">;
};

/**
 * Advanced settings with the CSRF/origin checks and secure-cookie behavior
 * enforced. These keys cannot be disabled through this module.
 */
export type UziAdvancedOptions = Omit<
  BetterAuthAdvancedOptions,
  "disableCSRFCheck" | "disableOriginCheck" | "useSecureCookies" | "defaultCookieAttributes" | "crossSubDomainCookies"
>;

export type UziEmailAndPasswordOptions = Omit<
  BetterAuthEmailAndPassword,
  "revokeSessionsOnPasswordReset"
>;

export type UziEmailVerificationOptions = BetterAuthEmailVerification;

/**
 * Application-facing configuration for {@link createAuth}.
 *
 * Everything security-relevant is either enforced here or explicitly owned by
 * the application: the database binding, the signing secret, the trusted
 * origins, email delivery callbacks and provider configuration.
 */
export interface UziAuthConfig {
  /** The application's pinned `betterAuth` factory, injected to avoid a mandatory dependency. */
  betterAuth: UziBetterAuthFactory;
  /** App-owned database: a Cloudflare D1 binding, `node:sqlite` handle, Kysely instance or adapter. */
  database: NonNullable<BetterAuthOptions["database"]>;
  /** App-owned signing secret of at least 32 characters. */
  secret: string;
  /** Exact origin of the application; https, or loopback http with `allowInsecureLoopback`. */
  baseURL: string;
  /** Additional exact https origins allowed to call the auth API. */
  trustedOrigins?: readonly string[];
  /** Explicitly permit loopback http origins for local development. */
  allowInsecureLoopback?: boolean;
  appName?: string;
  /** API mount path; defaults to the Better Auth standard. */
  basePath?: string;
  emailAndPassword?: UziEmailAndPasswordOptions;
  emailVerification?: UziEmailVerificationOptions;
  socialProviders?: BetterAuthOptions["socialProviders"];
  /** Application-chosen Better Auth plugins (for example two-factor). */
  plugins?: BetterAuthOptions["plugins"];
  session?: UziSessionOptions;
  rateLimit?: UziRateLimitOptions;
  account?: UziAccountOptions;
  advanced?: UziAdvancedOptions;
  user?: BetterAuthOptions["user"];
  secondaryStorage?: BetterAuthOptions["secondaryStorage"];
  logger?: BetterAuthOptions["logger"];
  hooks?: BetterAuthOptions["hooks"];
  verification?: BetterAuthOptions["verification"];
}

const MIN_SECRET_LENGTH = 32;

function assertNoForbiddenKeys(value: unknown, forbidden: readonly string[], field: string): void {
  if (value === null || typeof value !== "object") return;
  for (const key of forbidden) {
    if (key in (value as Record<string, unknown>)) {
      throw new UziAuthConfigError(
        `${field}.${key} is enforced by @tomny-dev/uzi/auth and cannot be set through createAuth`,
      );
    }
  }
}

/**
 * Validate the application configuration and merge it with the enforced
 * secure defaults. Returns the exact Better Auth options handed to the
 * injected factory. Exported so applications that build their Better Auth
 * instance directly can reuse the same enforcement.
 */
export function buildUziAuthOptions(config: UziAuthConfig): BetterAuthOptions {
  if (typeof config.betterAuth !== "function") {
    throw new UziAuthConfigError("createAuth requires the injected betterAuth factory from your pinned better-auth install");
  }
  if (!config.database) {
    throw new UziAuthConfigError("createAuth requires an app-owned database (for example a Cloudflare D1 binding)");
  }
  if (typeof config.secret !== "string" || config.secret.trim().length < MIN_SECRET_LENGTH) {
    throw new UziAuthConfigError(
      `createAuth requires a non-empty app-owned secret of at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  const base = parseTrustedOrigin(config.baseURL, {
    field: "baseURL",
    allowInsecureLoopback: config.allowInsecureLoopback,
  });
  const { trustedOrigins } = buildTrustedOrigins(config.baseURL, config.trustedOrigins, {
    allowInsecureLoopback: config.allowInsecureLoopback,
  });
  const secure = base.secure;

  if (config.basePath !== undefined) {
    if (
      typeof config.basePath !== "string" ||
      !config.basePath.startsWith("/") ||
      config.basePath.includes("..")
    ) {
      throw new UziAuthConfigError("basePath must be an absolute path beginning with '/' and must not contain '..'");
    }
  }

  assertNoForbiddenKeys(config.session, ["cookieCache"], "session");
  assertNoForbiddenKeys(config.rateLimit, ["storage", "enabled", "customStorage"], "rateLimit");
  assertNoForbiddenKeys(config.account, ["skipStateCookieCheck", "storeStateStrategy", "encryptOAuthTokens", "storeAccountCookie"], "account");
  assertNoForbiddenKeys(config.account?.accountLinking, ["allowDifferentEmails"], "account.accountLinking");
  assertNoForbiddenKeys(config.advanced, ["disableCSRFCheck", "disableOriginCheck", "useSecureCookies", "defaultCookieAttributes", "crossSubDomainCookies"], "advanced");
  assertNoForbiddenKeys(config.emailAndPassword, ["revokeSessionsOnPasswordReset"], "emailAndPassword");

  const emailAndPassword = config.emailAndPassword;
  if (emailAndPassword?.enabled && typeof emailAndPassword.sendResetPassword !== "function") {
    throw new UziAuthConfigError(
      "emailAndPassword.enabled requires an app-owned sendResetPassword callback so password recovery is wired to your email delivery",
    );
  }
  const sendOnSignUp =
    config.emailVerification?.sendOnSignUp ?? (emailAndPassword?.enabled ? true : undefined);
  const verificationWanted = sendOnSignUp === true || config.emailVerification?.sendOnSignIn === true;
  if (verificationWanted && typeof config.emailVerification?.sendVerificationEmail !== "function") {
    throw new UziAuthConfigError(
      "email verification is enabled but no sendVerificationEmail callback was provided; supply an app-owned email callback or disable it explicitly with emailVerification.sendOnSignUp: false",
    );
  }

  const session: BetterAuthSessionOptions = {
    ...(config.session ?? {}),
    // Enforced: sessions live in the application database and are therefore
    // revocable and expiry-checked on every authoritative read.
    storeSessionInDatabase: true,
    cookieCache: { enabled: false },
  };

  const account: BetterAuthAccount = {
    ...(config.account ?? {}),
    accountLinking: {
      enabled: false,
      ...(config.account?.accountLinking ?? {}),
    },
    // Enforced OAuth state/PKCE and token-at-rest safety.
    encryptOAuthTokens: true,
    skipStateCookieCheck: false,
    storeStateStrategy: "database",
    storeAccountCookie: false,
  };

  const advanced: BetterAuthAdvancedOptions = {
    ...(config.advanced ?? {}),
    // Enforced: origin/CSRF protection and protocol-appropriate cookies.
    useSecureCookies: secure,
    disableCSRFCheck: false,
    disableOriginCheck: false,
    defaultCookieAttributes: { secure },
  };

  return {
    database: config.database,
    secret: config.secret,
    baseURL: base.origin,
    ...(config.appName !== undefined && { appName: config.appName }),
    ...(config.basePath !== undefined && { basePath: config.basePath }),
    trustedOrigins,
    ...(emailAndPassword && {
      emailAndPassword: {
        ...emailAndPassword,
        // Enforced: a password reset revokes the user's existing sessions.
        revokeSessionsOnPasswordReset: true,
      },
    }),
    ...(config.emailVerification && {
      emailVerification: {
        ...config.emailVerification,
        ...(sendOnSignUp !== undefined && { sendOnSignUp }),
      },
    }),
    ...(config.socialProviders && { socialProviders: config.socialProviders }),
    ...(config.plugins && { plugins: config.plugins }),
    session,
    // Enforced: database-backed rate limiting, always on.
    rateLimit: {
      enabled: true,
      storage: "database",
      ...(config.rateLimit ?? {}),
    },
    account,
    advanced,
    ...(config.user && { user: config.user }),
    ...(config.secondaryStorage && { secondaryStorage: config.secondaryStorage }),
    ...(config.logger && { logger: config.logger }),
    ...(config.hooks && { hooks: config.hooks }),
    ...(config.verification && { verification: config.verification }),
  };
}