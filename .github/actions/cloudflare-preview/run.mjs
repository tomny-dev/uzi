import {
  realpathSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const env = process.env;
function names(input) {
  const list = (input || "").split(/\s+/).filter(Boolean);
  for (const key of list) {
    if (
      !/^[A-Z][A-Z0-9_]*$/.test(key) ||
      !env[key] ||
      /^(GITHUB_|RUNNER_|CLOUDFLARE_|GH_TOKEN$|UZI_)/.test(key)
    )
      throw Error("Invalid or missing application variable");
  }
  return list;
}
const root = realpathSync(env.GITHUB_WORKSPACE);
const cwd = realpathSync(resolve(root, env.UZI_DIRECTORY));
if (cwd !== root && !cwd.startsWith(root + "/"))
  throw Error("Invalid application directory");
if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID)
  throw Error("Missing Cloudflare credentials");
const config = env.UZI_CONFIG;
if (config && !/^[a-zA-Z0-9_.][a-zA-Z0-9_./-]*\.(jsonc?|toml)$/.test(config))
  throw Error("Invalid config path");
if (config && !realpathSync(resolve(cwd, config)).startsWith(root + "/"))
  throw Error("Config outside workspace");
const secrets = Object.fromEntries(
  names(env.UZI_SECRET_NAMES).map((key) => [key, env[key]]),
);
const tmp = mkdtempSync(join(env.RUNNER_TEMP, "uzi-worker-"));
try {
  const file = join(tmp, "secrets.json");
  const flags = [];
  if (Object.keys(secrets).length) {
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    flags.push("--secrets-file", file);
  }
  const { pull_request: pr } = JSON.parse(
    readFileSync(env.GITHUB_EVENT_PATH, "utf8"),
  );
  if (
    env.GITHUB_EVENT_NAME !== "pull_request" ||
    pr?.state !== "open" ||
    !Number.isSafeInteger(pr.number) ||
    pr.number <= 0 ||
    pr.head.repo?.full_name !== env.GITHUB_REPOSITORY ||
    pr.user.login === "dependabot[bot]" ||
    env.GITHUB_ACTOR === "dependabot[bot]" ||
    execFileSync("git", ["rev-parse", "HEAD"], {
      cwd,
      encoding: "utf8",
    }).trim() !== env.GITHUB_SHA
  )
    throw Error("Ineligible preview checkout");
  const alias = "pr-" + pr.number;
  const {
    UZI_WORKER: worker,
    UZI_SUBDOMAIN: subdomain,
    UZI_MARKER: marker,
  } = env;
  if (
    ![worker, subdomain].every((s) => /^[a-z0-9-]+$/.test(s || "")) ||
    !/^[a-zA-Z0-9._/-]+$/.test(marker) ||
    marker.startsWith("/") ||
    marker.includes("..") ||
    !env.UZI_CLI.startsWith("/")
  )
    throw Error("Invalid preview configuration");
  const revision = crypto.randomUUID();
  writeFileSync(join(cwd, marker), revision + "\n", { flag: "wx" });
  const report = join(tmp, "report.jsonl");
  const args = [
    "preview",
    "--worker-name",
    worker,
    "--name",
    alias,
    "--ignore-base-config",
    "--json",
    ...flags,
  ];
  if (config) args.push("--config", config);
  execFileSync(env.UZI_CLI, args, {
    cwd,
    env: { ...env, WRANGLER_OUTPUT_FILE_PATH: report },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const entry = readFileSync(report, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .find((e) => e.type === "preview");
  const url =
    "https://" + alias + "-" + worker + "." + subdomain + ".workers.dev";
  if (
    entry?.preview_name !== alias ||
    entry.worker_name !== worker ||
    !entry.preview_urls?.some((value) => value === url || value === url + "/")
  )
    throw Error("Unexpected preview report");
  writeFileSync(
    env.GITHUB_OUTPUT,
    "url=" + url + "\nrevision=" + revision + "\n",
    { flag: "a" },
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
