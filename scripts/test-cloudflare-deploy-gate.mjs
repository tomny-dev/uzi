import { actionPath, renderAction } from "./sync-cloudflare-quality.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

const workflow = readFileSync(".github/workflows/cloudflare-deploy.yml", "utf8");
const qualityWorkflow = readFileSync(".github/workflows/cloudflare-quality.yml", "utf8");
const opener = "node --input-type=module <<'NODE'\n";
const start = workflow.indexOf(opener);
if (start < 0) throw Error("Deployment resource check is missing");

const scriptStart = start + opener.length;
const scriptEnd = workflow.indexOf("\n          NODE", scriptStart);
if (scriptEnd < 0) throw Error("Deployment resource check is unterminated");

const validator = workflow
  .slice(scriptStart, scriptEnd)
  .split("\n")
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

const fixtureDir = mkdtempSync(join(process.cwd(), ".cloudflare-gate-test-"));
const filename = "wrangler.fixture.jsonc";
const databaseId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

let behaviorCases = 0;
let gateCases = 0;

try {
  writeFileSync(
    join(fixtureDir, filename),
    `{
      // Wrangler accepts JSONC comments and trailing commas.
      "name": "uzi-demo-ci",
      "d1_databases": [{
        "binding": "DB",
        "database_name": "uzi-demo-ci",
        "database_id": "${databaseId}",
      }],
    }`,
  );
  writeFileSync(
    join(fixtureDir, "fixture-env.jsonc"),
    `{
      "name": "app-worker-top",
      "d1_databases": [{
        "binding": "DB",
        "database_name": "app-db-top",
        "database_id": "11111111-1111-4111-8111-111111111111",
      }],
      "env": {
        "dev": {
          "name": "app-worker-dev",
          "d1_databases": [{
            "binding": "DB",
            "database_name": "app-db-dev",
            "database_id": "22222222-2222-4222-8222-222222222222",
          }],
        },
        "partial": {
          "name": "app-worker-partial",
        },
        "wrongid": {
          "name": "app-worker-wrong",
          "d1_databases": [{
            "binding": "DB",
            "database_name": "app-db-wrong",
            "database_id": "11111111-1111-4111-8111-111111111111",
          }],
        },
        "placeholder": {
          "name": "replace-with-your-worker-name",
          "d1_databases": [{
            "binding": "DB",
            "database_name": "replace-with-your-d1-name",
            "database_id": "33333333-3333-4333-8333-333333333333",
          }],
        },
      },
    }`,
  );
  writeFileSync(
    join(fixtureDir, "fixture-placeholder.jsonc"),
    `{
      "name": "replace-with-your-worker-name",
      "d1_databases": [{
        "binding": "DB",
        "database_name": "replace-with-your-d1-name",
        "database_id": "33333333-3333-4333-8333-333333333333",
      }],
    }`,
  );

  const defaults = {
    DEPLOY_ENVIRONMENT: "uzi-demo",
    WRANGLER_CONFIG: filename,
    DATABASE_BINDING: "DB",
    WRANGLER_ENVIRONMENT: "",
    EXPECTED_WORKER_NAME: "uzi-demo-ci",
    EXPECTED_DATABASE_ID: databaseId,
    SMOKE_URL: "https://uzi-demo-ci.example.workers.dev/api/health",
  };

  function validate(overrides = {}) {
    return spawnSync(process.execPath, ["--input-type=module"], {
      cwd: fixtureDir,
      input: validator,
      env: { ...process.env, ...defaults, ...overrides },
      encoding: "utf8",
    });
  }

  // Backward compatibility: an unset wrangler_environment keeps the documented
  // top-level-config behavior, including the legacy demo root-URL allowance.
  const legacy = validate({ SMOKE_URL: "https://uzi-demo-ci.example.workers.dev/" });
  behaviorCases += 1;
  assert.equal(legacy.status, 0, legacy.stderr || legacy.stdout);
  const valid = validate();
  behaviorCases += 1;
  assert.equal(valid.status, 0, valid.stderr || valid.stdout);

  for (const [label, changes] of [
    ["wrong Worker", { EXPECTED_WORKER_NAME: "other-worker" }],
    ["wrong D1", { EXPECTED_DATABASE_ID: "bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee" }],
    ["missing HTTPS", { SMOKE_URL: "http://uzi-demo-ci.example.workers.dev/api/health" }],
    ["unrelated Worker", { SMOKE_URL: "https://other-worker.example.workers.dev/api/health" }],
    ["missing DB", { DATABASE_BINDING: "OTHER_DB" }],
    ["missing Worker", { EXPECTED_WORKER_NAME: "" }],
    ["missing D1 ID", { EXPECTED_DATABASE_ID: "" }],
    ["custom demo domain", { SMOKE_URL: "https://example.com/" }],
    ["demo unrelated path", { SMOKE_URL: "https://uzi-demo-ci.example.workers.dev/api/items" }],
  ]) {
    const result = validate(changes);
    behaviorCases += 1;
    assert.notEqual(result.status, 0, `${label}: should reject before remote D1 writes`);
  }

  // Explicit named Wrangler environment selection: identity comes from the
  // selected env block, never implicitly from the top-level config.
  const production = {
    DEPLOY_ENVIRONMENT: "production",
    WRANGLER_CONFIG: "fixture-env.jsonc",
    SMOKE_URL: "https://app.example.com/api/health",
    EXPECTED_WORKER_NAME: "app-worker-dev",
    EXPECTED_DATABASE_ID: "22222222-2222-4222-8222-222222222222",
    WRANGLER_ENVIRONMENT: "dev",
  };
  // The single expected D1 identity cannot authorize another binding in the
  // deployed Worker, even if the migration target itself is correct.
  const devDatabase = {
    binding: "DB", database_name: "app-db-dev",
    database_id: "22222222-2222-4222-8222-222222222222",
  };
  const extraDatabase = {
    binding: "OTHER_DB", database_name: "app-db-other",
    database_id: "44444444-4444-4444-8444-444444444444",
  };
  const multiple = {
    name: "app-worker-dev",
    d1_databases: [devDatabase, extraDatabase],
  };
  writeFileSync(join(fixtureDir, "fixture-multiple-d1.jsonc"), JSON.stringify({
    ...multiple,
    env: { dev: multiple, single: { ...multiple, d1_databases: [devDatabase] } },
  }));
  for (const environment of ["", "dev"]) {
    const result = validate({
      ...production,
      WRANGLER_CONFIG: "fixture-multiple-d1.jsonc",
      WRANGLER_ENVIRONMENT: environment,
    });
    behaviorCases += 1;
    assert.notEqual(result.status, 0, "unchecked additional D1 binding must be rejected");
    assert.match(result.stderr, /requires exactly one D1 binding/);
  }
  const isolatedSingle = validate({
    ...production,
    WRANGLER_CONFIG: "fixture-multiple-d1.jsonc",
    WRANGLER_ENVIRONMENT: "single",
  });
  behaviorCases += 1;
  assert.equal(isolatedSingle.status, 0, isolatedSingle.stderr || isolatedSingle.stdout);

  const selected = validate(production);
  behaviorCases += 1;
  assert.equal(selected.status, 0, selected.stderr || selected.stdout);

  for (const [label, changes] of [
    ["top-level Worker name when env selected", { ...production, EXPECTED_WORKER_NAME: "app-worker-top" }],
    ["top-level D1 ID when env selected", { ...production, EXPECTED_DATABASE_ID: "11111111-1111-4111-8111-111111111111" }],
    ["missing env block", { ...production, WRANGLER_ENVIRONMENT: "missing" }],
    ["env block without D1 binding", { ...production, WRANGLER_ENVIRONMENT: "partial" }],
    ["env name with shell metacharacters", { ...production, WRANGLER_ENVIRONMENT: "dev;id" }],
    ["env name starting with a dash", { ...production, WRANGLER_ENVIRONMENT: "-dev" }],
    ["placeholder env identity", { ...production, WRANGLER_ENVIRONMENT: "placeholder", EXPECTED_WORKER_NAME: "replace-with-your-worker-name", EXPECTED_DATABASE_ID: "33333333-3333-4333-8333-333333333333" }],
    ["placeholder top-level identity", { DEPLOY_ENVIRONMENT: "production", WRANGLER_CONFIG: "fixture-placeholder.jsonc", SMOKE_URL: "https://app.example.com/api/health", EXPECTED_WORKER_NAME: "replace-with-your-worker-name", EXPECTED_DATABASE_ID: "33333333-3333-4333-8333-333333333333" }],
  ]) {
    const result = validate(changes);
    behaviorCases += 1;
    assert.notEqual(result.status, 0, `${label}: should reject before remote D1 writes`);
  }

  // UUID-shaped local fixtures must never pass the remote identity preflight,
  // even if the protected variable was accidentally set to the same sentinel.
  for (const id of [
    "00000000-0000-0000-0000-000000000000",
    "00000000-0000-4000-8000-000000000000",
  ]) {
    const worker = { name: "app-worker-dev", d1_databases: [{
      binding: "DB", database_name: "app-db-dev", database_id: id,
    }] };
    writeFileSync(join(fixtureDir, "fixture-zero-id.jsonc"), JSON.stringify({
      ...worker, env: { dev: worker },
    }));
    for (const environment of ["", "dev"]) {
      const result = validate({
        ...production,
        WRANGLER_CONFIG: "fixture-zero-id.jsonc",
        WRANGLER_ENVIRONMENT: environment,
        EXPECTED_DATABASE_ID: id,
      });
      behaviorCases += 1;
      assert.notEqual(result.status, 0, "placeholder D1 UUID must be rejected");
      assert.match(result.stderr, /Refusing placeholder D1 identity/);
    }
  }

  // Positive control: another env block's own identity is selected and matched.
  const wrongid = validate({
    ...production,
    WRANGLER_ENVIRONMENT: "wrongid",
    EXPECTED_WORKER_NAME: "app-worker-wrong",
    EXPECTED_DATABASE_ID: "11111111-1111-4111-8111-111111111111",
  });
  behaviorCases += 1;
  assert.equal(wrongid.status, 0, wrongid.stderr || wrongid.stdout);

  // Workflow gates: the same explicit selection reaches every Wrangler command,
  // caller-owned quality never skips required validation, and health stays mandatory.
  function stepBlocks(text) {
    const blocks = new Map();
    for (const part of text.split(/\n {6}- name: /).slice(1)) {
      const newline = part.indexOf("\n");
      const name = (newline < 0 ? part : part.slice(0, newline)).trim();
      blocks.set(name, part);
    }
    return blocks;
  }
  const deploySteps = stepBlocks(workflow);
  const qualitySteps = stepBlocks(qualityWorkflow);

  function gate(label, block, needles) {
    assert.ok(block, `${label}: step is missing from the workflow`);
    for (const needle of needles) {
      assert.ok(block.includes(needle), `${label}: missing ${needle}`);
    }
    gateCases += 1;
  }
  function gateReject(label, block, needles) {
    assert.ok(block, `${label}: step is missing from the workflow`);
    for (const needle of needles) {
      assert.ok(!block.includes(needle), `${label}: unexpectedly contains ${needle}`);
    }
    gateCases += 1;
  }

  const envSelection = [
    'WRANGLER_ENVIRONMENT: ${{ inputs.wrangler_environment }}',
    'ENV_ARGS=(--env "$WRANGLER_ENVIRONMENT")',
    '"${ENV_ARGS[@]}"',
  ];
  gate("deploy local migration", deploySteps.get("Apply migrations to fresh local D1 first"), envSelection);
  gate("deploy remote migration and Worker deploy", deploySteps.get("Migrate remote D1, then deploy Worker"), [
    ...envSelection,
    'd1 migrations apply "$DATABASE_BINDING" --remote "${ENV_ARGS[@]}"',
    'deploy "${ENV_ARGS[@]}" --config',
  ]);
  gate("quality workflow local migration", qualitySteps.get("Verify D1 migrations against fresh local database"), envSelection);
  gate("identity validation", deploySteps.get("Refuse mismatched environment resources before remote writes"), [
    'WRANGLER_ENVIRONMENT: ${{ inputs.wrangler_environment }}',
    "Invalid Wrangler environment name",
    "Selected Wrangler environment is missing from the config",
    "must declare its own Worker name",
    "/replace|placeholder|changeme/i",
  ]);
  gate("caller-owned quality gate", deploySteps.get("Check scripts and run application quality gate"), [
    "inputs.quality_validated_by_caller",
  ]);
  for (const stepName of [
    "Apply migrations to fresh local D1 first",
    "Refuse mismatched environment resources before remote writes",
    "Migrate remote D1, then deploy Worker",
    "Check deployed application health",
    "Run application-specific live smoke tests",
  ]) {
    gateReject(`required validation not skippable (${stepName})`, deploySteps.get(stepName), [
      "quality_validated_by_caller",
    ]);
  }
  gate("credential-free HTTPS health path", deploySteps.get("Check deployed application health"), [
    "curl --fail",
    "--proto '=https'",
    '[[ "$status" == 2[0-9][0-9] ]]',
  ]);
  gateReject("no custom health authentication", deploySteps.get("Check deployed application health"), [
    "HEALTH_TOKEN",
    "Authorization:",
    "AUTH_ARGS",
    "--location",
  ]);
  assert.doesNotMatch(workflow, /CLOUDFLARE_HEALTH_TOKEN/);
  gateCases += 1;
  assert.ok(workflow.includes("github.ref == inputs.deploy_ref"), "verify job must stay gated to the reviewed deployment ref");
  gateCases += 1;
  for (const text of [workflow, qualityWorkflow]) {
    assert.match(
      text,
      /wrangler_environment:\s*\n\s+description:[^\n]*\n\s+type: string\s*\n\s+required: false\s*\n\s+default: ''/,
      "wrangler_environment must be an optional string input defaulting to the top-level config",
    );
  }
  gateCases += 1;

  // Execute the actual run blocks with an isolated PATH and a recording pnpm
  // stub. No Wrangler binary, network, or Cloudflare credentials are used.
  // The Ubuntu workflows use empty Bash arrays under nounset (Bash >= 4.4).
  // Resolve the supported shell from the developer's PATH before isolating it;
  // macOS's system Bash 3.2 is not sufficient, and must not silently skip tests.
  const bashProbe = spawnSync("bash", ["-c",
    'if (( BASH_VERSINFO[0] > 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 4) )); then printf "%s" "$BASH"; else exit 1; fi',
  ], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
  });
  assert.equal(bashProbe.status, 0,
    "Offline Wrangler command sequencing requires Bash 4.4+ on PATH (install a newer Bash and put it first on PATH).");
  const bashPath = bashProbe.stdout;
  assert.ok(isAbsolute(bashPath), "Expected an absolute Bash executable path");

  const stubDir = mkdtempSync(join(fixtureDir, "stub-"));
  // The harness isolates PATH. Record the actual template and use a deterministic fixture.
  writeFileSync(join(stubDir, "mktemp"), `#!${bashPath}
[[ "$1" == -d && "$2" == "$RUNNER_TEMP/cloudflare-quality-d1.XXXXXXXX" ]] || exit 1
printf '%s' "$RUNNER_TEMP/cloudflare-quality-d1"
`, { mode: 0o700 });
  writeFileSync(join(stubDir, "rm"), `#!${bashPath}
[[ "$1" == -rf && "$2" == -- && "$3" == "$RUNNER_TEMP/cloudflare-quality-d1" ]]
`, { mode: 0o700 });
  const commandLog = join(stubDir, "commands.jsonl");
  writeFileSync(join(stubDir, "pnpm"), `#!${process.execPath}\n` +
    `import { appendFileSync } from "node:fs";\n` +
    `const args = process.argv.slice(2);\n` +
    `appendFileSync(process.env.COMMAND_LOG, JSON.stringify(args) + "\\n");\n` +
    `if (process.env.FAIL_MIGRATION === "1" && args[2] === "d1") process.exit(17);\n`,
    { mode: 0o700 });
  const appDir = mkdtempSync(join(fixtureDir, "app with spaces-"));
  writeFileSync(join(appDir, filename), "{}");
  function runCommands(block, environment, overrides = {}) {
    const marker = "        run: |\n";
    const offset = block.indexOf(marker);
    assert.notEqual(offset, -1, "migration run block missing");
    const lines = block.slice(offset + marker.length).split("\n");
    const end = lines.findIndex(line => line.trim() && !line.startsWith("          "));
    const script = lines.slice(0, end < 0 ? lines.length : end)
      .map(line => line.slice(10)).join("\n");
    writeFileSync(commandLog, "");
    const result = spawnSync(bashPath, ["-c", script], {
      cwd: fixtureDir, encoding: "utf8",
      env: {
        PATH: stubDir, COMMAND_LOG: commandLog, APP_DIRECTORY: appDir,
        DATABASE_BINDING: "DB", WRANGLER_CONFIG: filename, WRANGLER_VERSION: "4.163.0",
        WRANGLER_ENVIRONMENT: environment, RUNNER_TEMP: fixtureDir, ...overrides,
      },
    });
    assert.ifError(result.error);
    const commands = readFileSync(commandLog, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
    return { status: result.status, commands };
  }
  const localSteps = [
    [deploySteps.get("Apply migrations to fresh local D1 first"), "cloudflare-deploy-d1"],
    [qualitySteps.get("Verify D1 migrations against fresh local database"), "cloudflare-quality-d1"],
  ];
  assert.doesNotMatch(qualityWorkflow, /secrets\.|--remote|self-hosted|^    environment:/m);
  const action = readFileSync(actionPath, "utf8");
  assert.ok(action.includes("if: inputs.audit_high == 'true'"));
  assert.ok(action.includes("if: inputs.verify_d1_migrations == 'true'"));
  assert.ok(action.includes("dest: ${{ runner.temp }}/uzi-pnpm"));
  for (const [, ref] of action.matchAll(/- uses: (\S+)/g)) {
    assert.match(ref, /@[0-9a-f]{40}$/, "Nested quality actions require immutable refs");
  }
  assert.doesNotMatch(action, /secrets\.|--remote|runs-on:/);
  assert.equal(action, renderAction(qualityWorkflow),
    "Run node scripts/sync-cloudflare-quality.mjs after changing the reusable workflow");
  assert.match(qualityWorkflow, /persist-credentials: false/);
  assert.match(qualityWorkflow, /if: inputs.audit_high\s+run: pnpm audit --audit-level high/);
  const remoteStep = deploySteps.get("Migrate remote D1, then deploy Worker");
  const prefix = ["dlx", "wrangler@4.163.0"];
  const config = ["--config", join(appDir, filename)];
  let commandCases = 0;
  for (const environment of ["", "dev"]) {
    const selection = environment ? ["--env", environment] : [];
    for (const [block, persistence] of localSteps) {
      assert.deepEqual(runCommands(block, environment), { status: 0, commands: [
        [...prefix, "d1", "migrations", "apply", "DB", "--local", ...selection, ...config,
          "--persist-to", join(fixtureDir, persistence)],
      ] });
      commandCases++;
    }
    const migration = [...prefix, "d1", "migrations", "apply", "DB", "--remote", ...selection, ...config];
    const deploy = [...prefix, "deploy", ...selection, ...config];
    assert.deepEqual(runCommands(remoteStep, environment), { status: 0, commands: [migration, deploy] });
    assert.deepEqual(runCommands(remoteStep, environment, { FAIL_MIGRATION: "1" }), { status: 17, commands: [migration] });
    commandCases += 2;
  }
  const [qualityLocal, state] = localSteps[1];
  const locked = { WRANGLER_VERSION: "workspace" };
  const stubWrangler = `#!${process.execPath}\n` +
    `import { appendFileSync } from "node:fs";\n` +
    `appendFileSync(process.env.COMMAND_LOG, JSON.stringify(process.argv.slice(2)) + "\\n");\n` +
    `if (process.env.FAIL_MIGRATION === "1") process.exit(17);\n`;
  // Even a working global executable must not mask a missing frozen install.
  writeFileSync(join(stubDir, "wrangler"), stubWrangler, { mode: 0o700 });
  assert.deepEqual(runCommands(qualityLocal, "dev", locked), { status: 1, commands: [] });
  const rootBin = join(fixtureDir, "node_modules", ".bin");
  mkdirSync(rootBin, { recursive: true });
  writeFileSync(join(rootBin, "wrangler"), stubWrangler, { mode: 0o700 });
  const localCommand = ["d1", "migrations", "apply", "DB", "--local",
    "--env", "dev", ...config, "--persist-to", join(fixtureDir, state)];
  assert.deepEqual(runCommands(qualityLocal, "dev", locked), { status: 0, commands: [localCommand] });
  assert.deepEqual(runCommands(qualityLocal, "dev", { ...locked, FAIL_MIGRATION: "1" }),
    { status: 17, commands: [localCommand] });
  assert.deepEqual(runCommands(qualityLocal, "dev", { WRANGLER_VERSION: "latest" }),
    { status: 1, commands: [] });
  commandCases += 4;
  for (const block of [...localSteps.map(([step]) => step), remoteStep]) {
    assert.deepEqual(runCommands(block, "dev;invalid"), { status: 1, commands: [] });
    commandCases++;
  }
  console.log(`Offline Wrangler command sequencing passed ${commandCases} cases`);

  console.log(
    `Protected Cloudflare deployment resource guard passed ${behaviorCases} behavior cases and ${gateCases} workflow gates`,
  );
} finally {
  rmSync(fixtureDir, { recursive: true, force: true });
}