import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

// A fresh consumer resolution can pick a version that was published seconds
// earlier; the npm registry may advertise it before its tarball has finished
// propagating, so a frozen install can briefly fail with ERR_PNPM_FETCH_404.
// Wait out that propagation window with bounded retries instead of failing the
// whole job, while keeping genuine install errors fatal immediately.
const transientRegistryError = /ERR_PNPM_FETCH_404|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket hang up|NetworkError/i;
const retryDelaysMs = [30_000, 60_000, 120_000, 240_000];

export async function runPnpmInstall(args, cwd, extra = []) {
  for (let attempt = 0; ; attempt++) {
    const result = spawnSync("pnpm", [...args, ...extra], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    if (result.status === 0) {
      process.stdout.write(output);
      return;
    }
    process.stderr.write(output);
    const transient = transientRegistryError.test(output) || (result.error && transientRegistryError.test(String(result.error.message)));
    if (!transient || attempt >= retryDelaysMs.length) {
      throw new Error(`pnpm ${args.join(" ")} failed with exit code ${result.status ?? `signal ${result.signal}`}${result.error ? `: ${result.error.message}` : ""}`);
    }
    console.log(`Transient registry failure during pnpm ${args.join(" ")}; retry ${attempt + 1}/${retryDelaysMs.length} in ${retryDelaysMs[attempt] / 1000}s.`);
    await delay(retryDelaysMs[attempt]);
  }
}