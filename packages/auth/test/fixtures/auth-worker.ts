/**
 * Test-only fixture Worker: the native Workers/D1 integration surface an
 * application would deploy. The auth instance is built per request from the
 * Worker environment so each test dispatch gets fresh state; production
 * applications create their singleton once per isolate.
 *
 * The `betterAuth` factory is injected from the application's pinned install,
 * and the D1 binding, secret and base URL come from Worker bindings — nothing
 * about the account data is owned by Uzi.
 */
import { betterAuth } from "better-auth";
import { createAuth } from "../../src/index.js";

/** Structural Cloudflare D1 binding (matches the D1 surface Better Auth detects). */
export interface FixtureD1Result<T> {
  results: T[];
  meta: { changes: number; last_row_id: number };
}

export interface FixtureD1PreparedStatement {
  bind(...values: unknown[]): FixtureD1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<FixtureD1Result<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface FixtureD1Database {
  prepare(query: string): FixtureD1PreparedStatement;
  batch<T = unknown>(statements: FixtureD1PreparedStatement[]): Promise<FixtureD1Result<T>[]>;
  exec(query: string): Promise<unknown>;
}

export interface FixtureEnv {
  DB: FixtureD1Database;
  SECRET: string;
  BASE_URL: string;
}

/** URLs the fixture "emails" so host-side tests can complete verification. */
export const fixtureSentUrls: string[] = [];

export function createFixtureAuth(env: FixtureEnv) {
  return createAuth({
    betterAuth,
    database: env.DB,
    secret: env.SECRET,
    baseURL: env.BASE_URL,
    emailAndPassword: {
      enabled: true,
      sendResetPassword: async ({ user, url }) => {
        fixtureSentUrls.push(url);
        void user;
      },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, url }) => {
        fixtureSentUrls.push(url);
        void user;
      },
    },
  });
}

export default {
  async fetch(request: Request, env: FixtureEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/fixture/last-email") {
      return Response.json({ urls: fixtureSentUrls.splice(0, fixtureSentUrls.length) });
    }
    const auth = createFixtureAuth(env);
    return auth.handler(request);
  },
};