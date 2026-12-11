import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
// Keep the existing module sources and compiler boundaries; only the root
// published archive exposes the canonical platform entry points.
for (const [workspace, subpath] of [["@tomny-dev/cloudflare", "cloudflare"], ["@tomny-dev/ai", "ai"], ["@tomny-dev/auth", "auth"], ["@tomny-dev/email", "email"]]) {
  const source = join(root, "packages", subpath, "dist");
  const target = join(root, "dist", subpath);
  rmSync(source, { recursive: true, force: true });
  execFileSync("pnpm", ["--filter", workspace, "build"], { cwd: root, stdio: "inherit" });
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
}
