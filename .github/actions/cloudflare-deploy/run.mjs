import {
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
  execFileSync(cli, [...args, ...flags], { cwd, stdio: "inherit" });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
