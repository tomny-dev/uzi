import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Native Email Sending capture for the isolated Workers/Miniflare tests.
 *
 * The simulated binding never delivers real email: Miniflare persists each
 * accepted message's text and HTML bodies as temporary files under its own
 * per-instance directory in the OS temp root. Pointing TMPDIR at an isolated
 * root before any Miniflare instance starts keeps this process's captures
 * apart from every other test harness, and the files are read back here for
 * assertions. No real email is ever sent.
 */

const originalTmp = process.env.TMPDIR;
const isolatedRoot = mkdtempSync(join(tmpdir(), "uzi-email-capture-"));
const tmpDirKey = String("TMPDIR");
const env = process.env;
env[tmpDirKey] = isolatedRoot;

export interface CapturedEmails {
  /** Plain-text bodies captured from the binding simulation. */
  texts: string[];
  /** HTML bodies captured from the binding simulation. */
  htmls: string[];
}

function listMiniflareFiles(root: string): string[] {
  const files: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    return files;
  }
  const walk = (directory: string, depth: number): void => {
    if (depth > 6) return;
    let children: string[];
    try {
      children = readdirSync(directory);
    } catch {
      return;
    }
    for (const child of children) {
      const full = join(directory, child);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      if (stats.isDirectory()) {
        // The Durable-Object store directory holds internal SQLite state,
        // never captured message files.
        if (child === "email-store") continue;
        walk(full, depth + 1);
      } else if (stats.isFile()) {
        files.push(full);
      }
    }
  };
  for (const entry of entries) {
    if (!entry.startsWith("miniflare-")) continue;
    const full = join(root, entry);
    try {
      if (statSync(full).isDirectory()) walk(full, 0);
    } catch {
      // Instance directories disappear on dispose; skip anything unreadable.
    }
  }
  return files;
}

/** Snapshot every captured file so new captures can be diffed against it. */
export function snapshotCaptured(): Set<string> {
  return new Set(listMiniflareFiles(isolatedRoot));
}

function readNew(before: Set<string>): CapturedEmails {
  const captured: CapturedEmails = { texts: [], htmls: [] };
  for (const file of listMiniflareFiles(isolatedRoot)) {
    if (before.has(file)) continue;
    const normalized = file.split(/[\\/]/).join("/");
    let contents: string;
    try {
      contents = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (normalized.includes("/email-text/")) captured.texts.push(contents);
    else if (normalized.includes("/email-html/")) captured.htmls.push(contents);
  }
  return captured;
}

/**
 * Wait until the binding simulation has persisted at least one new capture.
 * Miniflare persists captured messages after the response is returned
 * (context.waitUntil), so callers poll briefly instead of racing.
 */
export async function waitForNewCaptured(
  before: Set<string>,
  options: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<CapturedEmails> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const intervalMs = options.intervalMs ?? 50;
  const deadline = Date.now() + timeoutMs;
  let last: CapturedEmails = { texts: [], htmls: [] };
  for (;;) {
    last = readNew(before);
    if (last.texts.length > 0 || last.htmls.length > 0) return last;
    if (Date.now() >= deadline) return last;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Read the current captures without waiting. */
export function readCaptured(before: Set<string>): CapturedEmails {
  return readNew(before);
}

/**
 * Wait until the on-disk capture set has been stable for a short window.
 * Miniflare persists captured messages after responses are returned, so a
 * straggling write from an earlier test could otherwise land inside a later
 * test's snapshot window. Tests settle before snapshotting.
 */
export async function settleCaptures(options: { stableMs?: number } = {}): Promise<void> {
  const stableMs = options.stableMs ?? 300;
  let previous = "";
  for (;;) {
    const current = listMiniflareFiles(isolatedRoot).sort().join("\n");
    if (current === previous) {
      // Require the set to be stable across at least one stableMs window.
      await new Promise((resolve) => setTimeout(resolve, stableMs));
      const settled = listMiniflareFiles(isolatedRoot).sort().join("\n");
      if (settled === current) return;
      previous = settled;
      continue;
    }
    previous = current;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Remove the isolated root and restore the process temp directory. */
export function disposeCapture(): void {
  if (originalTmp === undefined) delete process.env[tmpDirKey];
  else process.env[tmpDirKey] = originalTmp;
  rmSync(isolatedRoot, { recursive: true, force: true });
}