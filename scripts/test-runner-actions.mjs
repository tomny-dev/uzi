import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  symlinkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "actions-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", dir);
  const commit = (path) => {
    writeFileSync(join(dir, path), "file");
    git("add", path);
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "-qm",
      path,
    );
  };
  commit("app");
  mkdirSync(join(dir, "node_modules/.bin"), { recursive: true });
  for (const tool of ["wrangler", "opennextjs-cloudflare"])
    symlinkSync(join(dir, "pnpm"), join(dir, "node_modules/.bin", tool));
  const env = {
    GITHUB_WORKSPACE: dir,
    PATH: dir + ":" + process.env.PATH,
    RUNNER_TEMP: dir,
    GITHUB_SHA: git("rev-parse", "HEAD"),
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REPOSITORY: "owner/app",
    GITHUB_OUTPUT: join(dir, "output"),
    GITHUB_STEP_SUMMARY: join(dir, "summary"),
    GITHUB_EVENT_PATH: join(dir, "event"),
    UZI_DIRECTORY: dir,
    UZI_BRANCH: "main",
    CLOUDFLARE_API_TOKEN: "token",
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    GH_TOKEN: "fake",
    UZI_WORKER: "demo",
    UZI_SUBDOMAIN: "test",
    UZI_CLI: join(dir, "pnpm"),
    UZI_MARKER: "marker",
    UZI_SECRET_NAMES: "APP_KEY",
    APP_KEY: "synthetic",
    UZI_TOOL: "opennext",
  };
  function run(name, ok = true, overrides = {}) {
    const base = resolve(".github/actions", name);
    const yaml = readFileSync(join(base, "action.yml"), "utf8");
    const cmd = yaml.includes("run: |")
      ? yaml.split("run: |\n")[1].replace(/^        /gm, "")
      : 'node "$GITHUB_ACTION_PATH/run.mjs"';
    const result = spawnSync("bash", ["-ec", cmd], {
      cwd: dir,
      encoding: "utf8",
      env: { ...env, GITHUB_ACTION_PATH: base, ...overrides },
    });
    assert.equal(result.status === 0, ok, name + " " + result.stderr);
    assert.equal(
      readdirSync(dir).some((file) => file.startsWith("uzi-")),
      false,
    );
  }
  function mock(script) {
    writeFileSync(env.UZI_CLI, "#!/bin/bash\nset -eu\n" + script, {
      mode: 0o700,
    });
  }
  return { dir, env, run, git, commit, mock };
}

test("frozen install and disposable local migrations", (t) => {
  const { run, mock, dir } = fixture(t);
  mock('[[ "$*" == "install --frozen-lockfile" ]]');
  run("setup-pnpm", true, { MANAGER: "pnpm" });
  run("setup-pnpm", false, { MANAGER: "unsupported" });
  writeFileSync(join(dir, "wrangler.jsonc"), "{}");
  mock(
    '[[ "$*" == "d1 migrations apply DB --local --config wrangler.jsonc --env dev --persist-to "* ]]',
  );
  run("verify-d1-migrations", true, {
    BINDING: "DB",
    CONFIG: "wrangler.jsonc",
    TARGET: "dev",
  });
  run("verify-d1-migrations", false, {
    BINDING: "--remote",
    CONFIG: "wrangler.jsonc",
  });
});

test("freshness compares selected paths and fails on wrong checkout", (t) => {
  const { run, git, commit, env } = fixture(t);
  commit("other");
  commit("new.ts");
  git("checkout", "-q", "--detach", env.GITHUB_SHA);
  run("deployment-freshness", true, { BRANCH: "main", PATHS: "app" });
  run("deployment-freshness", true, { BRANCH: "main", PATHS: "app\n*.ts" });
  run("deployment-freshness", false, {
    BRANCH: "main",
    PATHS: "app",
    GITHUB_SHA: "invalid",
  });
  assert.equal(
    readFileSync(env.GITHUB_OUTPUT, "utf8"),
    "deploy=true\ndeploy=false\n",
  );
});

test("deploy restricts branch and removes secrets even on failure", (t) => {
  const { run, mock } = fixture(t);
  mock(
    '[[ "$*" == "deploy -- --secrets-file "* ]] && [[ "$(stat -c %a "$4")" == 600 ]]',
  );
  run("cloudflare-deploy");
  run("cloudflare-deploy", false, { APP_KEY: "" });
  run("cloudflare-deploy", false, { GITHUB_EVENT_NAME: "pull_request" });
  run("cloudflare-deploy", false, {
    APP_KEY: "123",
    UZI_NUMERIC_VARS: "APP_KEY",
  });
  mock("exit 1");
  run("cloudflare-deploy", false);
});

test("preview is bound to PR, returned alias and unique asset marker", (t) => {
  const { run, mock, env } = fixture(t);
  writeFileSync(
    env.GITHUB_EVENT_PATH,
    JSON.stringify({
      pull_request: {
        state: "open",
        number: 42,
        head: { repo: { full_name: env.GITHUB_REPOSITORY } },
        user: { login: "user" },
      },
    }),
  );
  const report = {
    type: "preview",
    preview_name: "pr-42",
    worker_name: "demo",
    preview_urls: ["https://pr-42-demo.test.workers.dev"],
  };
  mock(
    "echo progress\necho '" +
      JSON.stringify(report) +
      '\' > "$WRANGLER_OUTPUT_FILE_PATH"',
  );
  const pr = { GITHUB_EVENT_NAME: "pull_request" };
  run("cloudflare-preview", true, pr);
  assert.ok(
    readFileSync(env.GITHUB_OUTPUT, "utf8").includes(
      "revision=" +
        readFileSync(env.UZI_CLI.replace(/pnpm$/, "marker"), "utf8"),
    ),
  );
  run("cloudflare-preview", false, {
    ...pr,
    UZI_MARKER: "other",
    UZI_SUBDOMAIN: "unexpected",
  });
});

test("cleanup checks closure and smoke verifies JSON without redirects", (t) => {
  const { run, dir, env } = fixture(t);
  writeFileSync(
    env.GITHUB_EVENT_PATH,
    JSON.stringify({
      pull_request: {
        state: "closed",
        number: 42,
        head: { repo: { full_name: env.GITHUB_REPOSITORY } },
        user: { login: "user" },
      },
    }),
  );
  const preload = join(dir, "mock.cjs");
  writeFileSync(
    preload,
    `global.fetch=async(url,options)=>{
    if (options.redirect !== 'error') throw Error();
    if(options.method==='DELETE') {
      if(!url.endsWith('/demo/previews/pr-42')) throw Error();
      require('node:fs').writeFileSync('deleted','yes');
      return new Response(null,{status:204});
    }
    return Response.json({state:process.env.STATE,status:'ok'});
  };`,
  );
  const opts = {
    NODE_OPTIONS: "--require=" + preload,
    GITHUB_EVENT_NAME: "pull_request_target",
  };
  run("cloudflare-preview-cleanup", true, { ...opts, STATE: "open" });
  assert.ok(!readdirSync(dir).includes("deleted"));
  run("cloudflare-preview-cleanup", true, { ...opts, STATE: "closed" });
  assert.ok(readdirSync(dir).includes("deleted"));
  run("deployment-smoke-test", true, {
    ...opts,
    UZI_URL: "https://example.org",
    UZI_STATUS: "200",
    UZI_JSON: '{"status":"ok"}',
  });
  run("deployment-smoke-test", false, {
    ...opts,
    UZI_URL: "http://example.org",
  });
});

test("Worker verification ties the CLI report to the full deployment", (t) => {
  const { run, dir, mock } = fixture(t);
  const id = "12345678-1234-1234-1234-123456789abc";
  mock(
    `echo '{"type":"deploy","worker_name":"demo","version_id":"${id}"}' > "$WRANGLER_OUTPUT_FILE_PATH"`,
  );
  const preload = join(dir, "cloudflare.cjs");
  writeFileSync(
    preload,
    `global.setTimeout=cb=>cb();
 let calls=0;
 global.fetch=async()=>{
   if(calls++===0 && process.env.FAIL_ONCE) {
     if(process.env.FAIL_ONCE==="timeout") throw Error("timeout");
     return new Response(null,{status:Number(process.env.FAIL_ONCE)});
   }
   return Response.json({result:{deployments:[{versions:[{version_id:process.env.ACTIVE,percentage:Number(process.env.PERCENT)}]}]}});};`,
  );
  const opts = {
    NODE_OPTIONS: "--require=" + preload,
    UZI_VERIFY_WORKER: "demo",
    ACTIVE: id,
    PERCENT: "100",
  };
  run("cloudflare-deploy", true, opts);
  for (const FAIL_ONCE of ["503", "429", "timeout"])
    run("cloudflare-deploy", true, { ...opts, FAIL_ONCE });
  run("cloudflare-deploy", false, { ...opts, FAIL_ONCE: "403" });
  run("cloudflare-deploy", false, { ...opts, ACTIVE: "old" });
  run("cloudflare-deploy", false, { ...opts, PERCENT: "10" });
});
