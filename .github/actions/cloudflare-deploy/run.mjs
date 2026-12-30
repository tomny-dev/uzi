import {
  readFileSync,
  realpathSync,
  existsSync,
  mkdtempSync,
  writeFileSync,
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
  if (
    !["push", "workflow_dispatch"].includes(env.GITHUB_EVENT_NAME) ||
    env.GITHUB_REF !== "refs/heads/" + env.UZI_BRANCH ||
    execFileSync("git", ["rev-parse", "HEAD"], {
      cwd,
      encoding: "utf8",
    }).trim() !== env.GITHUB_SHA
  )
    throw Error("Expected trusted release checkout");
  const openNext = env.UZI_TOOL === "opennext";
  if (!openNext && env.UZI_TOOL !== "wrangler")
    throw Error("Unsupported deploy tool");
  const bin = openNext ? "opennextjs-cloudflare" : "wrangler";
  const cli = [cwd, root]
    .map((dir) => join(dir, "node_modules", ".bin", bin))
    .find((path) => existsSync(path));
  if (!cli) throw Error("Missing workspace CLI");
  const args = ["deploy"];
  if (config) args.push("--config", config);
  if (env.UZI_ENVIRONMENT) {
    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(env.UZI_ENVIRONMENT))
      throw Error("Invalid environment");
    args.push("--env", env.UZI_ENVIRONMENT);
  }
  const vars = names(env.UZI_NUMERIC_VARS);
  if (vars.some((key) => Object.hasOwn(secrets, key)))
    throw Error("Secret also requested as a plain variable");
  if (vars.length)
    flags.push(
      "--var",
      ...vars.map((key) => {
        if (!/^\d+$/.test(env[key])) throw Error("Expected numeric ID");
        return key + ":" + env[key];
      }),
    );
  if (openNext && flags.length) args.push("--");
  const worker = env.UZI_VERIFY_WORKER;
  if (
    worker &&
    (!/^[a-z0-9-]+$/.test(worker) ||
      !/^[a-f0-9]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID))
  )
    throw Error("Invalid Worker identity");
  const report = join(tmp, "deploy.jsonl");
  execFileSync(cli, [...args, ...flags], {
    cwd,
    stdio: "inherit",
    env: { ...env, WRANGLER_OUTPUT_FILE_PATH: report },
  });
  if (worker) {
    const entry = readFileSync(report, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .findLast((x) => x.type === "deploy");
    if (
      entry?.worker_name !== worker ||
      !/^[a-f0-9-]{36}$/.test(entry.version_id || "")
    )
      throw Error("Missing matching Wrangler deployment record");
    const endpoint =
      "https://api.cloudflare.com/client/v4/accounts/" +
      env.CLOUDFLARE_ACCOUNT_ID +
      "/workers/scripts/" +
      worker +
      "/deployments";
    for (let i = 0; i < 12; i++) {
      const response = await fetch(endpoint, {
        headers: { Authorization: "Bearer " + env.CLOUDFLARE_API_TOKEN },
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (
        response &&
        !response.ok &&
        ![408, 429].includes(response.status) &&
        response.status < 500
      )
        throw Error("Worker verification failed, HTTP " + response.status);
      if (response && !response.ok) await response.body?.cancel();
      const payload = response?.ok
        ? await response.json().catch(() => null)
        : null;
      const current = payload?.result?.deployments?.[0]?.versions;
      if (
        current?.length === 1 &&
        current[0].version_id === entry.version_id &&
        current[0].percentage === 100
      ) {
        console.log("Verified active Worker version", entry.version_id);
        break;
      }
      if (i === 11) throw Error("Worker version did not become active");
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
