import { describe, expect, it, vi } from "vitest";
import { isSameOrigin, readBoundedJson } from "./index.js";

const encode = (value: string) => new TextEncoder().encode(value);
function body(chunks: Uint8Array<ArrayBuffer>[], headers: HeadersInit = {}, cancel?: () => void) {
  return {
    headers: new Headers(headers),
    body: new ReadableStream<Uint8Array<ArrayBuffer>>({
      pull(controller) {
        const next = chunks.shift();
        if (next) controller.enqueue(next);
        else controller.close();
      },
      cancel,
    }),
  };
}

describe("readBoundedJson", () => {
  it("accepts a valid JSON value split across UTF-8 boundaries at the byte limit", async () => {
    const bytes = encode('{"value":"é"}');
    const split = bytes.indexOf(0xc3) + 1;
    expect(await readBoundedJson(body([bytes.slice(0, split), bytes.slice(split)]), { maxBytes: bytes.length }))
      .toEqual({ ok: true, value: { value: "é" } });
  });
  it("rejects declared oversize before reading", async () => {
    const request = { headers: new Headers({ "content-length": "9" }), body: new ReadableStream<Uint8Array<ArrayBuffer>>() };
    expect(await readBoundedJson(request, { maxBytes: 8 })).toEqual({ ok: false, reason: "payload_too_large" });
    expect(request.body.locked).toBe(false);
  });
  it.each([new Headers(), new Headers({ "content-length": "1" }), new Headers({ "content-length": "invalid" })])("enforces actual bytes regardless of headers %j", async (headers) => {
    const cancel = vi.fn();
    const request = body([encode('"ééé"'), encode(" ")], headers, cancel);
    expect(await readBoundedJson(request, { maxBytes: 7 })).toEqual({ ok: false, reason: "payload_too_large" });
    expect(cancel).toHaveBeenCalled();
    expect(request.body.locked).toBe(false);
  });
  it("rejects malformed, empty or invalid UTF-8", async () => {
    for (const chunks of [[], [encode("{")], [new Uint8Array([34, 0xff, 34])]]) {
      expect(await readBoundedJson(body(chunks), { maxBytes: 32 })).toEqual({ ok: false, reason: "invalid_json" });
    }
  });
  it("rejects absent, locked and failed streams", async () => {
    const headers = new Headers();
    expect(await readBoundedJson({ body: null, headers }, { maxBytes: 10 })).toEqual({ ok: false, reason: "invalid_json" });
    const request = body([encode("null")]);
    const reader = request.body.getReader();
    expect(await readBoundedJson(request, { maxBytes: 10 })).toEqual({ ok: false, reason: "invalid_json" });
    reader.releaseLock();
    const failed = new ReadableStream<Uint8Array<ArrayBuffer>>({ pull(controller) { controller.error(new Error("secret")); } });
    expect(await readBoundedJson({ headers, body: failed }, { maxBytes: 10 })).toEqual({ ok: false, reason: "invalid_json" });
    expect(failed.locked).toBe(false);
  });
  it("does not wait for cancellation to settle", async () => {
    const request = { headers: new Headers(), body: new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) { controller.enqueue(encode("oversize")); },
      cancel() { return new Promise<void>(() => {}); },
    }) };
    expect(await readBoundedJson(request, { maxBytes: 1 })).toEqual({ ok: false, reason: "payload_too_large" });
    expect(request.body.locked).toBe(false);
  });
  it.each([0, -1, 1.5, Infinity, NaN])("rejects invalid limit %s", async (maxBytes) => {
    await expect(readBoundedJson(body([]), { maxBytes })).rejects.toThrow(RangeError);
  });
});

describe("isSameOrigin", () => {
  const request = (headers: HeadersInit = {}, url = "https://app.example.com/api") => ({ url, headers: new Headers(headers) });
  it("requires the exact serialized origin by default", () => {
    expect(isSameOrigin(request({ origin: "https://app.example.com" }))).toBe(true);
    expect(isSameOrigin(request())).toBe(false);
    for (const origin of ["null", "https://sibling.example.com", "https://app.example.com:444", "http://app.example.com", "https://app.example.com/path", "https://user@app.example.com", "https://app.example.com, https://other.example.com"]) {
      expect(isSameOrigin(request({ origin }), { allowMissingOrigin: true })).toBe(false);
    }
  });
  it("allows missing Origin only by explicit policy, not conflicting browser metadata", () => {
    expect(isSameOrigin(request(), { allowMissingOrigin: true })).toBe(true);
    for (const site of ["cross-site", "same-site", "unknown"]) {
      expect(isSameOrigin(request({ "sec-fetch-site": site }), { allowMissingOrigin: true })).toBe(false);
      expect(isSameOrigin(request({ origin: "https://app.example.com", "sec-fetch-site": site }))).toBe(false);
    }
    expect(isSameOrigin(request({ "sec-fetch-site": "same-origin" }), { allowMissingOrigin: true })).toBe(true);
    expect(isSameOrigin(request({}, "invalid"), { allowMissingOrigin: true })).toBe(false);
  });
});
