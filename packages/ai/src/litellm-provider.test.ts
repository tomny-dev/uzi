import { describe, expect, it, vi } from "vitest";
import { createLiteLLMProvider, normalizeLiteLLMBaseUrl } from "./index.js";

describe("LiteLLM provider", () => {
  it.each([
    ["https://proxy.example.com", "https://proxy.example.com/v1"],
    [" https://proxy.example.com/v1/ ", "https://proxy.example.com/v1"],
    ["https://proxy.example.com/prefix/v1/v1", "https://proxy.example.com/prefix/v1"],
    ["http://localhost:4000/", "http://localhost:4000/v1"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeLiteLLMBaseUrl(input)).toBe(expected);
  });
  it.each(["", "not a URL", "ftp://proxy.example.com", "https://user:secret@proxy.example.com", "https://proxy.example.com?key=secret", "https://proxy.example.com#fragment"])("rejects invalid proxy configuration", (url) => {
    expect(() => normalizeLiteLLMBaseUrl(url)).toThrow(TypeError);
  });
  it("passes normalized trusted settings to the existing provider factory, without network calls or caching", () => {
    const provider = (model: string) => ({ model });
    const factory = vi.fn(() => provider);
    const fetch = vi.fn<typeof globalThis.fetch>();
    const result = createLiteLLMProvider({ baseURL: "https://proxy.example.com/v1/", apiKey: " key ", fetch }, factory);
    expect(result).toBe(provider);
    expect(result("model-a")).toEqual({ model: "model-a" });
    expect(factory).toHaveBeenCalledWith({ name: "litellm", baseURL: "https://proxy.example.com/v1", apiKey: "key", fetch });
    expect(fetch).not.toHaveBeenCalled();
    createLiteLLMProvider({ baseURL: "https://proxy.example.com", apiKey: "different-key" }, factory);
    expect(factory).toHaveBeenCalledTimes(2);
  });
  it.each(["", "  ", "key\r\nother"])("rejects invalid keys before calling the provider", (apiKey) => {
    const factory = vi.fn();
    expect(() => createLiteLLMProvider({ baseURL: "https://proxy.example.com", apiKey }, factory)).toThrow(TypeError);
    expect(factory).not.toHaveBeenCalled();
  });
});
