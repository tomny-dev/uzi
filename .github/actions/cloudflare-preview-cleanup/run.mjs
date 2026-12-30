import { readFileSync } from "node:fs";

const env = process.env;
const pr = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")).pull_request;
const number = pr?.number;
if (
  env.GITHUB_EVENT_NAME !== "pull_request_target" ||
  pr?.state !== "closed" ||
  !Number.isSafeInteger(number) ||
  number <= 0 ||
  pr.head.repo?.full_name !== env.GITHUB_REPOSITORY ||
  pr.user.login === "dependabot[bot]"
)
  throw Error("Ineligible preview cleanup");
if (
  !/^[a-z0-9-]+$/.test(env.UZI_WORKER || "") ||
  !/^[a-f0-9]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID) ||
  !env.CLOUDFLARE_API_TOKEN ||
  !env.GH_TOKEN
)
  throw Error("Missing cleanup configuration");
const current = await fetch(
  "https://api.github.com/repos/" + env.GITHUB_REPOSITORY + "/pulls/" + number,
  {
    headers: { Authorization: "Bearer " + env.GH_TOKEN },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  },
);
if (!current.ok) throw Error("Failed to verify PR state");
if ((await current.json()).state === "closed") {
  const path =
    env.CLOUDFLARE_ACCOUNT_ID +
    "/workers/workers/" +
    env.UZI_WORKER +
    "/previews/pr-" +
    number;
  const response = await fetch(
    "https://api.cloudflare.com/client/v4/accounts/" + path,
    {
      method: "DELETE",
      redirect: "error",
      headers: { Authorization: "Bearer " + env.CLOUDFLARE_API_TOKEN },
      signal: AbortSignal.timeout(30000),
    },
  );
  if (response.status !== 204) {
    const result = await response.json();
    const absent =
      response.status === 404 && result.errors?.some((e) => e.code === 10025);
    if (!absent && (!response.ok || !result.success))
      throw Error("Preview cleanup failed, HTTP " + response.status);
  }
}
