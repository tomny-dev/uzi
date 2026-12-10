import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * Representative OpenNext compatibility evidence for the auth integration:
 * the CI pipeline builds this application through the OpenNext/Cloudflare
 * adapter pipeline without deploying anything. The example's node:sqlite
 * database is Node-only by design; an OpenNext deployment swaps in the
 * application's own D1-compatible database adapter.
 */
export default defineCloudflareConfig({});
