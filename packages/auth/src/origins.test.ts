import { describe, expect, it } from "vitest";
import { UziAuthConfigError } from "./errors.js";
import { buildTrustedOrigins, isLoopbackHost, parseTrustedOrigin } from "./origins.js";

describe("isLoopbackHost", () => {
  it("accepts only loopback hostnames", () => {
    for (const host of ["localhost", "127.0.0.1", "127.5.5.5", "::1", "[::1]"]) {
      expect(isLoopbackHost(host)).toBe(true);
    }
    for (const host of ["example.com", "10.0.0.1", "0.0.0.0", "localhot"]) {
      expect(isLoopbackHost(host)).toBe(false);
    }
  });
});

describe("parseTrustedOrigin", () => {
  const field = { field: "baseURL" as const };

  it("accepts exact https origins and normalizes them", () => {
    expect(parseTrustedOrigin("https://app.example.com", field)).toEqual({
      origin: "https://app.example.com",
      secure: true,
    });
    expect(parseTrustedOrigin("https://APP.Example.COM:443/", field).origin).toBe("https://app.example.com");
    expect(parseTrustedOrigin("https://app.example.com:8443", field).origin).toBe("https://app.example.com:8443");
  });

  it("accepts loopback http only with the explicit development opt-in", () => {
    const optIn = { ...field, allowInsecureLoopback: true };
    expect(parseTrustedOrigin("http://localhost:3000", optIn).origin).toBe("http://localhost:3000");
    expect(parseTrustedOrigin("http://127.0.0.1:8787", optIn).secure).toBe(false);
    expect(() => parseTrustedOrigin("http://localhost:3000", field)).toThrow(UziAuthConfigError);
  });

  it("rejects http on any non-loopback host", () => {
    const optIn = { ...field, allowInsecureLoopback: true };
    for (const value of ["http://app.example.com", "http://10.0.0.1:3000", "http://192.168.1.5:3000"]) {
      expect(() => parseTrustedOrigin(value, optIn)).toThrow(UziAuthConfigError);
    }
  });

  it("rejects wildcards, patterns, paths, queries, fragments and credentials", () => {
    for (const value of [
      "https://*.example.com",
      "https://app.*.com",
      "https://exa?ple.com",
      "https://app.example.com/callback",
      "https://app.example.com/?next=/x",
      "https://app.example.com#frag",
      "https://user:pass@app.example.com",
      "ftp://app.example.com",
      "app.example.com",
      "",
      "   ",
    ]) {
      expect(() => parseTrustedOrigin(value, field), value).toThrow(UziAuthConfigError);
    }
  });

  it("rejects non-string input", () => {
    expect(() => parseTrustedOrigin(undefined, field)).toThrow(UziAuthConfigError);
    expect(() => parseTrustedOrigin(["https://a.com"], field)).toThrow(UziAuthConfigError);
  });
});

describe("buildTrustedOrigins", () => {
  it("always trusts the base origin first and collapses duplicates", () => {
    const { trustedOrigins, secure } = buildTrustedOrigins("https://app.example.com", [
      "https://app.example.com",
      "https://cdn.example.com",
    ]);
    expect(trustedOrigins).toEqual(["https://app.example.com", "https://cdn.example.com"]);
    expect(secure).toBe(true);
  });

  it("refuses http entries unless the development opt-in is explicit", () => {
    expect(() =>
      buildTrustedOrigins("http://localhost:3000", ["http://localhost:4000"], {
        allowInsecureLoopback: true,
      }),
    ).not.toThrow();
    expect(() =>
      buildTrustedOrigins("https://app.example.com", ["http://localhost:3000"]),
    ).toThrow(UziAuthConfigError);
    expect(() =>
      buildTrustedOrigins("https://app.example.com", ["http://localhost:3000"], {
        allowInsecureLoopback: true,
      }),
    ).not.toThrow();
  });

  it("refuses wildcard trusted origins", () => {
    expect(() =>
      buildTrustedOrigins("https://app.example.com", ["https://*.example.com"]),
    ).toThrow(UziAuthConfigError);
  });
});