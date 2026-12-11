import { describe, expect, it } from "vitest";
import { UziEmailConfigError, assertTrustedEmailUrl, escapeHtml, parseTrustedEmailOrigin } from "./index.js";

describe("parseTrustedEmailOrigin", () => {
  it("accepts exact https origins and rejects everything else", () => {
    expect(parseTrustedEmailOrigin("https://app.example.com", { field: "origin" })).toEqual({
      origin: "https://app.example.com",
      secure: true,
    });
    for (const bad of ["", "app.example.com", "https://app.example.com/path", "https://app.example.com?q=1", "*.example.com", "ftp://app.example.com", "http://app.example.com", "https://user:pass@app.example.com"]) {
      expect(() => parseTrustedEmailOrigin(bad, { field: "origin" })).toThrow(UziEmailConfigError);
    }
  });

  it("allows loopback http only with the explicit opt-in", () => {
    expect(() => parseTrustedEmailOrigin("http://localhost:3000", { field: "origin" })).toThrow(/allowInsecureLoopback/);
    expect(parseTrustedEmailOrigin("http://localhost:3000", { field: "origin", allowInsecureLoopback: true }).secure).toBe(false);
    expect(() => parseTrustedEmailOrigin("http://example.com", { field: "origin", allowInsecureLoopback: true })).toThrow(UziEmailConfigError);
  });
});

describe("assertTrustedEmailUrl", () => {
  const allowedOrigins = ["https://app.example.com"];

  it("accepts a link on a trusted https origin", () => {
    expect(assertTrustedEmailUrl("https://app.example.com/verify-email?token=abc", { allowedOrigins })).toBe(
      "https://app.example.com/verify-email?token=abc",
    );
  });

  it("rejects untrusted origins, relative URLs and embedded credentials", () => {
    expect(() => assertTrustedEmailUrl("https://evil.example.com/verify", { allowedOrigins })).toThrow(UziEmailConfigError);
    expect(() => assertTrustedEmailUrl("/verify", { allowedOrigins })).toThrow(UziEmailConfigError);
    expect(() => assertTrustedEmailUrl("https://user:pass@app.example.com/verify", { allowedOrigins })).toThrow(UziEmailConfigError);
  });

  it("never echoes the token-bearing link in errors", () => {
    const secretUrl = "https://evil.example.com/verify?token=SUPERSECRET";
    try {
      assertTrustedEmailUrl(secretUrl, { allowedOrigins });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).not.toContain("SUPERSECRET");
      expect((error as Error).message).not.toContain("evil.example.com");
    }
  });

  it("requires a non-empty allowlist and validates its entries", () => {
    expect(() => assertTrustedEmailUrl("https://app.example.com/v", { allowedOrigins: [] })).toThrow(UziEmailConfigError);
    expect(() => assertTrustedEmailUrl("https://app.example.com/v", { allowedOrigins: ["not-an-origin"] })).toThrow(UziEmailConfigError);
  });
});

describe("escapeHtml", () => {
  it("escapes every HTML-sensitive character", () => {
    expect(escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;",
    );
  });
});