/**
 * The application's auth singleton for this Next.js fixture.
 *
 * The application owns every security-relevant decision: the pinned Better
 * Auth install (`better-auth` at an exact version), the signing secret, the
 * database, the trusted origins and the email delivery callbacks. Uzi only
 * enforces the secure defaults on top, through `createAuth`.
 *
 * Environment:
 * - AUTH_SECRET  required; a random string of at least 32 characters
 *   (for example the output of `openssl rand -base64 48`)
 * - AUTH_BASE_URL optional; the exact public origin of the app. Defaults to
 *   http://localhost:3000 for local development, which is allowed as a
 *   loopback http origin only.
 * - AUTH_DB_PATH optional; SQLite database file for sessions, accounts and
 *   rate limiting. Defaults to ./auth.db. Set to ":memory:" for tests.
 *
 * Inside a Cloudflare Worker request (the OpenNext-built worker exercised by
 * tests/opennext-worker.node.mjs), the application's own `DB` D1 binding is
 * used instead of node:sqlite; the same app-owned migrations run against it.
 */
import type { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  buildUziAuthOptions,
  createAuth,
  type UziAuth,
  type UziAuthConfig,
} from "@tomny-dev/uzi/auth";

/** Structural Cloudflare D1 binding surface (matches the D1 surface Better Auth detects). */
export interface ExampleD1Result<T> {
  results: T[];
  meta: { changes: number; last_row_id: number };
}

export interface ExampleD1PreparedStatement {
  bind(...values: unknown[]): ExampleD1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<ExampleD1Result<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface ExampleD1Database {
  prepare(query: string): ExampleD1PreparedStatement;
  batch<T = unknown>(statements: ExampleD1PreparedStatement[]): Promise<ExampleD1Result<T>[]>;
  exec(query: string): Promise<unknown>;
}

declare global {
  interface CloudflareEnv {
    /** The application's D1 database binding; the application owns its schema. */
    DB?: ExampleD1Database;
  }
}

/**
 * The application's D1 database when a Cloudflare Worker request is serving
 * (the OpenNext-built worker runtime), or undefined elsewhere. The Node route
 * path (`next dev`, the node:test route tests) keeps its node:sqlite database.
 */
function workerD1Database(): ExampleD1Database | undefined {
  let env: CloudflareEnv;
  try {
    ({ env } = getCloudflareContext());
  } catch {
    // Not inside a Cloudflare Worker request context.
    return undefined;
  }
  const db = env.DB;
  if (db && typeof db.prepare === "function" && "batch" in db && "exec" in db) {
    return db;
  }
  return undefined;
}

/**
 * The Node-route database. `node:sqlite` is imported lazily so the
 * Workers/OpenNext runtime — where it is Node-only — never loads it; the D1
 * binding above owns those runtimes.
 */
async function nodeSqliteDatabase(): Promise<DatabaseSync> {
  const { DatabaseSync } = await import("node:sqlite");
  return new DatabaseSync(process.env.AUTH_DB_PATH ?? "auth.db");
}

const DEFAULT_BASE_URL = "http://localhost:3000";

function buildConfig(secret: string, database: UziAuthConfig["database"]): UziAuthConfig {
  const baseUrl = process.env.AUTH_BASE_URL ?? DEFAULT_BASE_URL;
  return {
    betterAuth,
    database,
    secret,
    baseURL: baseUrl,
    // The default development URL is a loopback http origin; createAuth still
    // enforces exact https origins for every non-loopback host.
    allowInsecureLoopback: baseUrl.startsWith("http://"),
    emailAndPassword: {
      enabled: true,
      // App-owned delivery. This fixture logs instead of sending mail; a
      // production application delivers through its own email provider.
      sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => {
        console.log(`[auth-next-example] password reset link for ${user.email}: ${url}`);
      },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, url }: { user: { email: string }; url: string }) => {
        console.log(`[auth-next-example] verification link for ${user.email}: ${url}`);
      },
    },
  };
}

let singleton: UziAuth | undefined;
let pending: Promise<UziAuth> | undefined;

/**
 * Create (once) the app's auth instance from the injected factory, applying
 * the migrations generated from the pinned Better Auth install first.
 */
export function getAuth(): Promise<UziAuth> {
  if (singleton) return Promise.resolve(singleton);
  pending ??= create().catch((error: unknown) => {
    // Do not cache the failure; the next request can retry.
    pending = undefined;
    throw error;
  });
  return pending;
}

async function create(): Promise<UziAuth> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error(
      "examples/auth-next: set AUTH_SECRET to a random string of at least 32 characters (for example `openssl rand -base64 48`)",
    );
  }
  const config = buildConfig(
    secret,
    workerD1Database() ?? (await nodeSqliteDatabase()),
  );

  // Apply the migrations generated from the pinned Better Auth install.
  // Production apps run the same migrations through the Better Auth CLI or
  // their own migration tooling; the tables are owned by the application.
  const { runMigrations } = await getMigrations(buildUziAuthOptions(config), {
    throwOnUnsafe: false,
  });
  await runMigrations();

  singleton = createAuth(config);
  return singleton;
}