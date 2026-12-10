// @vitest-environment node
import { describe, expect, it } from "vitest";
import { UziAuthConfigError } from "./errors.js";
import { buildUziAuthOptions, type UziAuthConfig } from "./options.js";

const SECRET = "test-secret-0123456789abcdef0123456789";

function baseConfig(overrides: Partial<UziAuthConfig> = {}): UziAuthConfig {
  return {
    betterAuth: (() => ({})) as unknown as UziAuthConfig["betterAuth"],
    database: { prepare: () => ({}) } as UziAuthConfig["database"],
    secret: SECRET,
    baseURL: "https://app.example.com",
    ...overrides,
  };
}

describe("buildUziAuthOptions enforcement", () => {
  it("applies the enforced secure defaults", () => {
    const options = buildUziAuthOptions(baseConfig());
    expect(options.baseURL).toBe("https://app.example.com");
    expect(options.trustedOrigins).toEqual(["https://app.example.com"]);
    expect(options.rateLimit).toMatchObject({ enabled: true, storage: "database" });
    expect(options.session).toMatchObject({ storeSessionInDatabase: true });
    expect(options.session?.cookieCache).toEqual({ enabled: false });
    expect(options.advanced).toMatchObject({
      useSecureCookies: true,
      disableCSRFCheck: false,
      disableOriginCheck: false,
      defaultCookieAttributes: { secure: true },
    });
    expect(options.account).toMatchObject({
      encryptOAuthTokens: true,
      skipStateCookieCheck: false,
      storeStateStrategy: "database",
      storeAccountCookie: false,
      accountLinking: { enabled: false },
    });
  });

  it("defaults email verification on for email/password sign-up and requires app-owned callbacks", () => {
    expect(() =>
      buildUziAuthOptions(
        baseConfig({ emailAndPassword: { enabled: true, sendResetPassword: async () => {} } }),
      ),
    ).toThrow(/sendVerificationEmail/);
    const options = buildUziAuthOptions(
      baseConfig({
        emailAndPassword: { enabled: true, sendResetPassword: async () => {} },
        emailVerification: { sendVerificationEmail: async () => {} },
      }),
    );
    expect(options.emailVerification?.sendOnSignUp).toBe(true);
  });

  it("requires the app-owned reset callback whenever email/password is enabled", () => {
    expect(() =>
      buildUziAuthOptions(baseConfig({ emailAndPassword: { enabled: true } })),
    ).toThrow(/sendResetPassword/);
  });

  it("revokes sessions on password reset", () => {
    const options = buildUziAuthOptions(
      baseConfig({
        emailAndPassword: { enabled: true, sendResetPassword: async () => {} },
        emailVerification: { sendVerificationEmail: async () => {} },
      }),
    );
    expect(options.emailAndPassword?.revokeSessionsOnPasswordReset).toBe(true);
  });

  it("rejects a missing, short or whitespace-only secret", () => {
    for (const secret of ["", "   ", "short", SECRET.slice(0, 31)]) {
      expect(() => buildUziAuthOptions(baseConfig({ secret })), secret).toThrow(UziAuthConfigError);
    }
  });

  it("rejects a missing database and a missing injected factory", () => {
    expect(() => buildUziAuthOptions(baseConfig({ database: undefined }))).toThrow(/database/);
    expect(() =>
      buildUziAuthOptions(baseConfig({ betterAuth: undefined as unknown as UziAuthConfig["betterAuth"] })),
    ).toThrow(/betterAuth factory/);
  });

  it("rejects non-exact and insecure base URLs", () => {
    expect(() => buildUziAuthOptions(baseConfig({ baseURL: "https://*.example.com" }))).toThrow(UziAuthConfigError);
    expect(() => buildUziAuthOptions(baseConfig({ baseURL: "http://app.example.com" }))).toThrow(UziAuthConfigError);
    // Loopback http requires the explicit development opt-in.
    expect(() => buildUziAuthOptions(baseConfig({ baseURL: "http://localhost:3000" }))).toThrow(/allowInsecureLoopback/);
    const dev = buildUziAuthOptions(
      baseConfig({ baseURL: "http://localhost:3000", allowInsecureLoopback: true }),
    );
    expect(dev.baseURL).toBe("http://localhost:3000");
    expect(dev.trustedOrigins).toEqual(["http://localhost:3000"]);
    expect(dev.advanced?.useSecureCookies).toBe(false);
    expect(dev.advanced?.defaultCookieAttributes).toEqual({ secure: false });
  });

  it("refuses weakened security keys passed by JavaScript consumers", () => {
    const forbidden = [
      { session: { cookieCache: { enabled: true } } },
      { rateLimit: { storage: "memory" } },
      { rateLimit: { enabled: false } },
      { rateLimit: { customStorage: {} } },
      { advanced: { disableCSRFCheck: true } },
      { advanced: { disableOriginCheck: true } },
      { advanced: { useSecureCookies: false } },
      { advanced: { defaultCookieAttributes: { secure: false } } },
      { advanced: { crossSubDomainCookies: { enabled: true } } },
      { account: { skipStateCookieCheck: true } },
      { account: { storeStateStrategy: "cookie" } },
      { account: { storeAccountCookie: true } },
      { account: { accountLinking: { allowDifferentEmails: true } } },
      { emailAndPassword: { revokeSessionsOnPasswordReset: false } },
    ];
    for (const override of forbidden) {
      expect(() => buildUziAuthOptions(baseConfig(override as Partial<UziAuthConfig>))).toThrow(
        UziAuthConfigError,
      );
    }
  });

  it("lets applications opt into account linking and rate-limit tuning but not unsafe linking", () => {
    const options = buildUziAuthOptions(
      baseConfig({
        account: { accountLinking: { enabled: true } },
        rateLimit: { window: 60, max: 10 },
      }),
    );
    expect(options.account?.accountLinking).toEqual({ enabled: true });
    expect(options.rateLimit).toMatchObject({ window: 60, max: 10, storage: "database", enabled: true });
  });

  it("validates basePath", () => {
    expect(() => buildUziAuthOptions(baseConfig({ basePath: "api/auth" }))).toThrow(/basePath/);
    expect(() => buildUziAuthOptions(baseConfig({ basePath: "/a/../b" }))).toThrow(/basePath/);
    expect(buildUziAuthOptions(baseConfig({ basePath: "/identity" })).basePath).toBe("/identity");
  });

  it("passes app-owned plugins, providers and user settings through", () => {
    const plugins = [] as NonNullable<UziAuthConfig["plugins"]>;
    const options = buildUziAuthOptions(
      baseConfig({
        plugins,
        appName: "Example",
        socialProviders: { github: { clientId: "id", clientSecret: "secret" } },
      }),
    );
    expect(options.plugins).toBe(plugins);
    expect(options.appName).toBe("Example");
    expect(options.socialProviders).toBeDefined();
  });
});