import { describe, expect, it } from "vitest";
import { UziEmailConfigError } from "./errors.js";
import { parseTrustedEmailOrigin, parseTrustedEmailUrl } from "./links.js";

describe("parseTrustedEmailUrl", () => {
  it("accepts absolute https URLs", () => {
    const url = parseTrustedEmailUrl("https://app.example.com/api/auth/verify-email?token=abc");
    expect(url.origin).toBe("https://app.example.com");
  });

  it("rejects relative, non-absolute and credentialed URLs", () => {
    expect(() => parseTrustedEmailUrl("/relative/path")).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl("")).toThrow(UziEmailConfigError);
    expect(() => parseTrustedEmailUrl(undefined)).toThrow(UziEmailConfigError);
    expect(() =>
      parseTrustedEmailUrl("https://user:" + "pw" + "@app.example.com/"),
    ).toThrow(UziEmailConfigError);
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

  it("rejects the unspecified 0.0.0.0 destination even with the opt-in", () => {
    expect(() => parseTrustedEmailUrl("http://0.0.0.0:3000/", { allowInsecureLoopback: true })).toThrow(
      UziEmailConfigError,
    );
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

describe("parseTrustedEmailOrigin", () => {
  it("canonicalizes exact https origins, keeping non-default ports significant", () => {
    expect(parseTrustedEmailOrigin("https://app.example.com").origin).toBe("https://app.example.com");
    // The default port normalizes away...
    expect(parseTrustedEmailOrigin("https://app.example.com:443").origin).toBe("https://app.example.com");
    // ...while a non-default port stays part of the origin.
    expect(parseTrustedEmailOrigin("https://app.example.com:8443").origin).toBe("https://app.example.com:8443");
  });

  it("rejects anything that is not a single exact origin", () => {
    for (const value of [
      "",
      42,
      "https://app.example.com/path",
      "https://app.example.com/?q=1",
      "https://app.example.com/#frag",
      "https://user:" + "pw" + "@app.example.com",
      "https://*.example.com",
      "not a url",
    ]) {
      expect(() => parseTrustedEmailOrigin(value), JSON.stringify(value)).toThrow(UziEmailConfigError);
    }
  });

  it("applies the same scheme policy as links: https, or loopback http with the opt-in", () => {
    expect(() => parseTrustedEmailOrigin("http://localhost:3000")).toThrow(/allowInsecureLoopback/);
    expect(() => parseTrustedEmailOrigin("http://app.example.com", { allowInsecureLoopback: true })).toThrow(
      /non-loopback/,
    );
    expect(parseTrustedEmailOrigin("http://localhost:3000", { allowInsecureLoopback: true }).secure).toBe(false);
    // The unspecified 0.0.0.0 destination is not loopback.
    expect(() => parseTrustedEmailOrigin("http://0.0.0.0:3000", { allowInsecureLoopback: true })).toThrow(
      /non-loopback/,
    );
  });
});

describe("trusted-origin allowlist enforcement", () => {
  const allowlist = { trustedOrigins: ["https://app.example.com"] };

  it("accepts a link on a configured https origin", () => {
    expect(
      parseTrustedEmailUrl("https://app.example.com/api/auth/verify-email?token=abc", allowlist).origin,
    ).toBe("https://app.example.com");
  });

  it("rejects a foreign HTTPS origin (cross-origin negative case)", () => {
    const error = (() => {
      try {
        parseTrustedEmailUrl("https://evil.example.com/verify?token=abc", allowlist);
        return null;
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toBeInstanceOf(UziEmailConfigError);
    // The token-bearing link is never echoed.
    expect((error as Error).message).not.toContain("evil.example.com");
    expect((error as Error).message).not.toContain("token=abc");
  });

  it("matches the exact origin including a non-default port", () => {
    const ported = { trustedOrigins: ["https://app.example.com:8443"] };
    expect(
      parseTrustedEmailUrl("https://app.example.com:8443/verify", ported).origin,
    ).toBe("https://app.example.com:8443");
    // The same host on another port is a different origin.
    expect(() => parseTrustedEmailUrl("https://app.example.com:9443/verify", ported)).toThrow(
      UziEmailConfigError,
    );
    // And the bare default port does not stand in for the configured port.
    expect(() => parseTrustedEmailUrl("https://app.example.com/verify", ported)).toThrow(
      UziEmailConfigError,
    );
  });

  it("normalizes default ports on configured entries", () => {
    expect(
      parseTrustedEmailUrl("https://app.example.com:443/verify", {
        trustedOrigins: ["https://app.example.com"],
      }).origin,
    ).toBe("https://app.example.com");
  });

  it("requires the opt-in for loopback http entries and links alike", () => {
    // A loopback http entry without the opt-in fails entry validation, even
    // for an otherwise valid https link.
    expect(() =>
      parseTrustedEmailUrl("https://app.example.com/", {
        trustedOrigins: ["http://localhost:3000"],
      }),
    ).toThrow(/allowInsecureLoopback/);
    const optedIn = { trustedOrigins: ["http://localhost:3000"], allowInsecureLoopback: true };
    expect(
      parseTrustedEmailUrl("http://localhost:3000/verify", optedIn).origin,
    ).toBe("http://localhost:3000");
    // A foreign https link stays rejected even when a loopback entry exists.
    expect(() =>
      parseTrustedEmailUrl("https://app.example.com/verify", optedIn),
    ).toThrow(UziEmailConfigError);
  });

  it("rejects an empty allowlist and invalid entries as configuration errors", () => {
    expect(() => parseTrustedEmailUrl("https://app.example.com/", { trustedOrigins: [] })).toThrow(
      /must not be empty/,
    );
    expect(() =>
      parseTrustedEmailUrl("https://app.example.com/", { trustedOrigins: ["https://app.example.com/path"] }),
    ).toThrow(UziEmailConfigError);
  });
});