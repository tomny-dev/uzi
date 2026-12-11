// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  EMAIL_ADDRESS_MAX_LENGTH,
  EMAIL_URL_MAX_LENGTH,
  isLoopbackHost,
  isValidEmailAddress,
  parseSafeEmailUrl,
  requireValidEmailAddress,
  validateBranding,
} from "./config.js";
import { UziEmailConfigError } from "./errors.js";

describe("email address validation", () => {
  it("accepts ordinary addresses", () => {
    for (const value of [
      "user@example.com",
      "first.last+tag@sub.example.co.uk",
      "a!#$%&'*+-/=?^_`{|}~b@example.org",
    ]) {
      expect(isValidEmailAddress(value), value).toBe(true);
    }
  });

  it("rejects malformed, oversized and header-breaking addresses", () => {
    for (const value of [
      "",
      "user",
      "user@",
      "@example.com",
      "two@@example.com",
      "user@localhost",
      "user@.example.com",
      "user@example..com",
      "user name@example.com",
      "user,other@example.com",
      "user <injection>@example.com",
      "user@example.com\r\nBcc: evil@example.org",
      `x${"y".repeat(EMAIL_ADDRESS_MAX_LENGTH)}@example.com`,
      `${"l".repeat(65)}@example.com`,
      null,
      42,
      {},
    ]) {
      expect(isValidEmailAddress(value), JSON.stringify(value ?? null)).toBe(false);
    }
  });

  it("rejects with a field-naming error that never echoes the value", () => {
    const secret = "victim@example.com extra";
    try {
      requireValidEmailAddress(secret, "from");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).toContain("from");
      expect((error as Error).message).not.toContain(secret);
    }
    expect(requireValidEmailAddress("ok@example.com", "from")).toBe("ok@example.com");
  });
});

describe("safe URL validation", () => {
  it("accepts https URLs and preserves them", () => {
    const url = "https://app.example.com/api/auth/verify-email?token=abc123";
    expect(parseSafeEmailUrl(url, "url")).toBe(url);
  });

  it("rejects non-https URLs and unsafe shapes without echoing values", () => {
    const cases: [unknown, string][] = [
      ["http://app.example.com/verify", "http://app.example.com/verify"],
      ["javascript:alert(1)", "javascript:alert(1)"],
      ["data:text/html,<script>x</script>", "data:text/html,x"],
      ["ftp://app.example.com/file", "ftp://app.example.com/x"],
      ["https://user:pass@app.example.com/verify", "https://user:pass@app.example.com"],
      [`https://app.example.com/${"p".repeat(EMAIL_URL_MAX_LENGTH)}`, "long"],
      ["https://app.example.com/verify\n ", "https://app.example.com/\n "],
      ["not a url", "not a url"],
      ["", "empty"],
      [null, "null"],
    ];
    for (const [value, label] of cases) {
      let error: unknown;
      try {
        parseSafeEmailUrl(value, "url");
      } catch (caught) {
        error = caught;
      }
      expect(error, String(label)).toBeInstanceOf(UziEmailConfigError);
      if (typeof value === "string" && value.length > 0 && value.length < 60) {
        expect((error as Error).message).not.toContain(value);
      }
      expect((error as Error).message).toContain("url");
    }
  });

  it("allows loopback http only with the explicit development opt-in", () => {
    expect(() => parseSafeEmailUrl("http://localhost:3000/verify", "url")).toThrow(UziEmailConfigError);
    expect(() => parseSafeEmailUrl("http://127.0.0.1:3000/verify", "url")).toThrow(UziEmailConfigError);
    expect(parseSafeEmailUrl("http://localhost:3000/verify", "url", { allowInsecureLoopback: true })).toBe(
      "http://localhost:3000/verify",
    );
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("evil.example.com")).toBe(false);
  });
});

describe("branding validation", () => {
  it("accepts a valid brand", () => {
    expect(() =>
      validateBranding({
        appName: "Example App",
        supportEmail: "support@example.com",
        logoUrl: "https://app.example.com/logo.png",
        accentColor: "#0f62fe",
      }),
    ).not.toThrow();
    expect(() => validateBranding(undefined)).not.toThrow();
  });

  it("rejects invalid brand values without echoing them", () => {
    const cases: [Parameters<typeof validateBranding>[0], string][] = [
      [{ appName: "" }, "appName"],
      [{ appName: "x".repeat(101) }, "appName"],
      [{ appName: "Bad\u0000Name" }, "appName"],
      [{ supportEmail: "not-an-email" }, "supportEmail"],
      [{ logoUrl: "http://app.example.com/logo.png" }, "logoUrl"],
      [{ logoUrl: `https://app.example.com/${"p".repeat(500)}` }, "logoUrl"],
      [{ accentColor: "red" }, "accentColor"],
      [{ accentColor: "#12345" }, "accentColor"],
    ];
    for (const [branding, field] of cases) {
      let error: unknown;
      try {
        validateBranding(branding);
      } catch (caught) {
        error = caught;
      }
      expect(error, field).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).toContain(`branding.${field}`);
    }
  });
});