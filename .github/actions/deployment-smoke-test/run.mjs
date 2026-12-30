import { isDeepStrictEqual } from "node:util";

const url = new URL(process.env.UZI_URL);
if (url.protocol !== "https:" || url.username || url.password || url.hash)
  throw Error("Expected anonymous HTTPS");
const status = Number(process.env.UZI_STATUS);
const fields = JSON.parse(process.env.UZI_JSON || "{}");
if (!fields || Array.isArray(fields) || typeof fields !== "object")
  throw Error("Expected JSON object");
for (let attempt = 1; attempt <= 25; attempt++) {
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (response.status !== status)
      throw Error("Unexpected HTTP " + response.status);
    if (Object.keys(fields).length) {
      const payload = await response.json();
      for (const [key, value] of Object.entries(fields)) {
        if (
          !Object.hasOwn(payload, key) ||
          !isDeepStrictEqual(payload[key], value)
        )
          throw Error("JSON mismatch");
      }
    } else await response.body?.cancel();
    console.log("Deployment smoke passed");
    break;
  } catch {
    if (attempt === 25)
      throw Error("Deployment smoke failed after 25 attempts");
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
