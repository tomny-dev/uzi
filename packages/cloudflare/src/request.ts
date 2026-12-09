/** A request parsing failure, independent of application HTTP response contracts. */
export type BoundedJsonResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly reason: "payload_too_large" | "invalid_json" };

export interface BoundedJsonOptions {
  readonly maxBytes: number;
}

/** Read JSON once, limiting actual wire bytes even when Content-Length is absent or false. */
export async function readBoundedJson(
  request: Pick<Request, "body" | "headers">,
  { maxBytes }: BoundedJsonOptions,
): Promise<BoundedJsonResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError("maxBytes must be a positive safe integer");
  }
  const invalid = { ok: false, reason: "invalid_json" } as const;
  const tooLarge = { ok: false, reason: "payload_too_large" } as const;
  const declared = request.headers.get("content-length");
  // A declared length is an early rejection hint, never proof of the actual size.
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    return tooLarge;
  }
  if (!request.body) return invalid;
  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = request.body.getReader();
  } catch {
    return invalid;
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        // Cancellation can reject or remain pending (e.g. a teed stream).
        // Neither should delay or replace the size-limit result.
        void reader.cancel().catch(() => undefined);
        return tooLarge;
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return { ok: true, value: JSON.parse(chunks.join("")) as unknown };
  } catch {
    void reader.cancel().catch(() => undefined);
    return invalid;
  } finally {
    reader.releaseLock();
  }
}

export interface RequestOriginOptions {
  /** Explicit policy for authenticated non-browser callers with no Origin header. */
  readonly allowMissingOrigin?: boolean;
}

/**
 * Compare the browser's exact serialized origin with the request URL.
 * This is a CSRF-oriented primitive, not authentication or CORS authorization.
 */
export function isSameOrigin(
  request: Pick<Request, "url" | "headers">,
  { allowMissingOrigin = false }: RequestOriginOptions = {},
): boolean {
  let target: URL;
  try {
    target = new URL(request.url);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(target.protocol)) return false;
  const site = request.headers.get("sec-fetch-site");
  // Reject conflicting browser metadata, including same-site sibling domains.
  if (site !== null && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  if (origin === null) return allowMissingOrigin;
  return origin === target.origin;
}
