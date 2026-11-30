import { copyFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const example = join(root, "examples/cloudflare-app");
const [destination, uziVersion, cloudflareVersion, ...extra] = process.argv.slice(2);
const exactVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (!destination || extra.length || !exactVersion.test(uziVersion || "") || !exactVersion.test(cloudflareVersion || "")) {
  throw new Error("Usage: node scripts/export-cloudflare-starter.mjs <new-directory> <exact-uzi-version> <exact-cloudflare-version>");
}
const target = resolve(destination);
const parent = realpathSync(dirname(target));
const parentRelative = relative(root, parent);
if (!parentRelative || (!parentRelative.startsWith(`..${sep}`) && parentRelative !== "..")) {
  throw new Error("Export outside the Uzi workspace into a new directory");
}
const manifest = JSON.parse(readFileSync(join(example, "package.json"), "utf8"));
const { packageManager, engines, pnpm } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const config = JSON.parse(readFileSync(join(example, "wrangler.jsonc"), "utf8"));
const wranglerVersion = manifest.scripts["db:local"].match(/\bwrangler@(\d+\.\d+\.\d+)\b/)?.[1];
if (!wranglerVersion) throw new Error("Example must pin Wrangler");
manifest.name = "uzi-cloudflare-app";
manifest.packageManager = packageManager;
manifest.engines = engines;
manifest.pnpm = pnpm;
manifest.dependencies["@tomny-dev/uzi"] = uziVersion;
manifest.dependencies["@tomny-dev/cloudflare"] = cloudflareVersion;
manifest.devDependencies.wrangler = wranglerVersion;
manifest.scripts.dev = "pnpm build && wrangler dev --local --config wrangler.local.jsonc --ip 127.0.0.1";
manifest.scripts["db:local"] = "wrangler d1 migrations apply DB --local --config wrangler.local.jsonc";
delete manifest.scripts["db:remote"];
delete manifest.scripts.deploy;
config.name = "uzi-local-example";
config.d1_databases[0].database_name = "uzi-local-example";
config.d1_databases[0].database_id = "00000000-0000-4000-8000-000000000000";

// Explicit source allowlist: never copy workspace links, .env, dist or prepared remote configuration.
const files = ["index.html", "vite.config.ts", "tsconfig.json", "src/main.tsx", "worker/index.ts", "tests/worker.node.mjs", "migrations/0001_items.sql"];
mkdirSync(target); // Fail rather than modifying an existing directory.
try {
  for (const file of files) {
    mkdirSync(dirname(join(target, file)), { recursive: true });
    copyFileSync(join(example, file), join(target, file));
  }
  copyFileSync(join(example, "STARTER.md"), join(target, "README.md"));
  writeFileSync(join(target, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
  writeFileSync(join(target, "wrangler.local.jsonc"), JSON.stringify(config, null, 2) + "\n");
  writeFileSync(join(target, ".gitignore"), "node_modules/\ndist/\n.wrangler/\n.env*\n.dev.vars*\n");
} catch (error) {
  rmSync(target, { recursive: true, force: true });
  throw error;
}
console.log(`Exported starter to ${target}. Install only after both exact package versions are released.`);
