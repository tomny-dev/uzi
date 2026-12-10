import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

/** The committed, app-owned fixture migration (generated from the pinned Better Auth). */
export const MIGRATION_SQL_PATH = fileURLToPath(
  new URL("../fixtures/migrations/0001_auth.sql", import.meta.url),
);

export async function readMigrationSql(): Promise<string> {
  return readFile(MIGRATION_SQL_PATH, "utf8");
}

/** Split the committed migration into single statements for D1 batch execution. */
export function migrationStatements(sql: string): string[] {
  return sql
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)
    .map((statement) => statement + ";");
}

export interface FixtureMiniflare {
  mf: Miniflare;
  db: Awaited<ReturnType<Miniflare["getD1Database"]>>;
  dispose(): Promise<void>;
}

/**
 * Start a real workerd runtime with a real D1 database and apply the
 * committed fixture migration, exactly like an application would apply its
 * own app-owned migrations before serving traffic.
 */
export async function createNativeD1Fixture(
  script?: string,
  bindings?: Record<string, string>,
): Promise<FixtureMiniflare> {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      ...(script
        ? { scriptPath: script }
        : { script: `export default { async fetch() { return new Response("ok"); } }` }),
      ...(bindings ? { bindings } : {}),
      d1Databases: ["DB"],
    }),
  );
  await mf.ready;
  const db = await mf.getD1Database("DB");
  for (const statement of migrationStatements(await readMigrationSql())) {
    await db.prepare(statement).run();
  }
  return {
    mf,
    db,
    dispose: () => mf.dispose(),
  };
}