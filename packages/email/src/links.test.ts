import { describe, expect, it } from "vitest";
import { UziEmailConfigError } from "./errors.js";
import { parseTrustedEmailUrl } from "./links.js";

describe("parseTrustedEmailUrl", () => {
  it("accepts absolute https URLs", () => {
    const url = parseTrustedEmailUrl("https://app.example.com/api/auth/verify-email?token=abc");
    expect(url.origin).toBe("https://app.example.com");
  });

  it("rejects relative, non-absolute and credentialed URLs", () => {
    expect(() => parseTrustedEmailUrl("/relative/path")).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl("")).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl(undefined)).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl("https://user:" + "pw" + "@app.example.com/")).toThrow(UziEmailConfigError);
  });

  it("rejects non-http schemes such as javascript: and data:", () => {
    expect(() => parseTrustedEmailUrl("javascript:alert(1)")).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl("data:text/html,<script>alert(1)</script>")).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl("mailto:user@example.com")).toThrow(UziEmailConfigError);
  });

  it("rejects every http origin by default, including loopback", () => {
    expect(() => parseTrustedEmailUrl("http://app.example.com/")).toThrow(/https/i);
    expect(() => parseTrustedEmailUrl("http://localhost:3000/")).toThrow(/https/i);
    expect(() => parseTrustedEmailUrl("http://127.0.0.1:8787/")).toThrow(/https/i);
  });

  it("allows loopback http only through the explicit development opt-in", () => {
    const options = { allowInsecureLoopback: true };
    expect(parseTrustedEmailUrl("http://localhost:3000/", options).origin).toBe("http://localhost:3000");
    expect(parseTrustedEmailUrl("http://127.0.0.1:8787/", options).origin).toBe("http://127.0.0.1:8787");
    expect(parseTrustedEmailUrl("http://[::1]:3000/", options).origin).toBe("http://[::1]:3000");
    // The opt-in never extends to non-loopback hosts.
    expect(() => parseTrustedEmailUrl("http://app.example.com/", options)).toThrow(/https/i);
  });

  it("never echoes the URL into an error message: links carry tokens", () => {
    const secret = "https://app.example.com/verify?token=super-secret-token";
    try {
      parseTrustedEmailUrl("http://app.example.com/verify?token=super-secret-token");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).not.toContain("super-secret-token");
    }
    try {
      parseTrustedEmailUrl(secret.replace("https://", "javascript:"));
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain("super-secret-token");
    }
  });
});