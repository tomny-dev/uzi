import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

export const FIXTURE_SENDER = "noreply@uzi-email.test";
export const FIXTURE_BASE_URL = "https://app.example.com";
export const FIXTURE_BRAND = { appName: "Uzi Fixture" };

export interface CapturedEmail {
  messageId: string;
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export interface EmailFixture {
  mf: Miniflare;
  /** Isolated per-run temp root Miniflare writes its email store under. */
  tmpRoot: string;
  dispose(): Promise<void>;
  /** Read the email the native binding captured for the latest send. */
  readCapturedEmail(): Promise<CapturedEmail>;
}

/**
 * Start a real workerd runtime with the native Cloudflare Email Sending
 * binding (`send_email`) configured with a sender allowlist, exactly like
 * an application would configure its Wrangler deployment. The binding
 * captures every accepted message into Miniflare's local email store before
 * `send()` resolves, so tests can deterministically inspect what the
 * binding received. The store lives under an isolated per-run temp root,
 * keeping captures out of the shared temp space.
 */
export async function createNativeEmailFixture(options: {
  scriptPath: string;
  bindings?: Record<string, string>;
  allowedSenderAddresses?: string[];
}): Promise<EmailFixture> {
  // Miniflare resolves its temp root through os.tmpdir() at construction;
  // an isolated per-run TMPDIR keeps the email store isolated per test run.
  const tmpRoot = await mkdtemp(join(tmpdir(), "uzi-email-fixture-"));
  const previousTmpdir = process.env.TMPDIR;
  process.env.TMPDIR = tmpRoot;
  try {
    const mf = new Miniflare(
      convertV4MiniflareOptions({
        modules: true,
        // The Email Sending binding is invoked through a service-binding RPC
        // call, which requires a 2024-04-03-or-later compatibility date.
        compatibilityDate: "2025-03-17",
        scriptPath: options.scriptPath,
        bindings: {
          FROM: FIXTURE_SENDER,
          BASE_URL: FIXTURE_BASE_URL,
          BRAND: JSON.stringify(FIXTURE_BRAND),
          ...options.bindings,
        },
        ...(options.allowedSenderAddresses
          ? {
              email: {
                send_email: [
                  { name: "EMAIL", allowed_sender_addresses: options.allowedSenderAddresses },
                ],
              },
            }
          : {}),
      }),
    );
    await mf.ready;
    return {
      mf,
      tmpRoot,
      dispose: async () => {
        await mf.dispose();
        if (previousTmpdir === undefined) {
          delete process.env.TMPDIR;
        } else {
          process.env.TMPDIR = previousTmpdir;
        }
        await rm(tmpRoot, { recursive: true, force: true });
      },
      readCapturedEmail: () => readLatestCapturedEmail(tmpRoot),
    };
  } catch (error) {
    if (previousTmpdir === undefined) {
      delete process.env.TMPDIR;
    } else {
      process.env.TMPDIR = previousTmpdir;
    }
    await rm(tmpRoot, { recursive: true, force: true });
    throw error;
  }
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

/**
 * The native binding persists every accepted message into Miniflare's local
 * email store (a SQLite database under the temp root) before `send()`
 * resolves, with the captured text and HTML bodies. Read the newest `sent`
 * row from that store.
 */
async function readLatestCapturedEmail(tmpRoot: string): Promise<CapturedEmail> {
  const files = await listFiles(tmpRoot);
  const store = files
    .filter(
      (file) =>
        file.includes("email-store") &&
        file.endsWith(".sqlite") &&
        !file.endsWith("-sqlite") &&
        !file.includes("metadata.sqlite"),
    )
    .at(-1);
  if (!store) {
    throw new Error(`No Miniflare email store under ${tmpRoot}; saw: ${files.join(", ") || "(nothing)"}`);
  }
  const db = new DatabaseSync(store, { readOnly: true });
  try {
    const row = db
      .prepare("SELECT data FROM emails WHERE kind = 'sent' ORDER BY seq DESC LIMIT 1")
      .get() as { data?: string } | undefined;
    if (!row?.data) {
      throw new Error(`The email store at ${store} captured no sent message`);
    }
    const captured = JSON.parse(row.data) as {
      messageId?: string;
      from?: string;
      to?: string[];
      subject?: string;
      text?: string;
      html?: string;
    };
    return {
      messageId: captured.messageId ?? "",
      from: captured.from ?? "",
      to: captured.to ?? [],
      subject: captured.subject ?? "",
      text: captured.text ?? "",
      html: captured.html ?? "",
    };
  } finally {
    db.close();
  }
}