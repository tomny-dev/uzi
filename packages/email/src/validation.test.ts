import { describe, expect, it } from "vitest";
import { UziEmailConfigError } from "./errors.js";
import {
  assertValidBodies,
  assertValidRecipient,
  assertValidSender,
  assertValidSubject,
  isValidEmailAddress,
  isValidEmailSender,
  MAX_EMAIL_ADDRESS_LENGTH,
} from "./validation.js";

describe("email address validation", () => {
  it("accepts bare validated addresses", () => {
    for (const value of [
      "user@example.com",
      "first.last+tag@sub.example.co.uk",
      "a@b-c.example",
    ]) {
      expect(isValidEmailAddress(value), value).toBe(true);
      expect(isValidEmailSender(value), value).toBe(true);
    }
  });

  it("rejects display names, brackets, lists and malformed addresses", () => {
    for (const value of [
      "not a valid sender",
      "Name <noreply@example.com>",
      "<noreply@example.com>",
      "noreply@example.com, ops@example.com",
      "noreply@example.com,ops@example.com",
      "noreply@example",
      "noreply@-example.com",
      "noreply@example..com",
      "@example.com",
      "noreply@",
      "",
      "noreply@example.com ",
      "noreply ex@example.com",
    ]) {
      expect(isValidEmailAddress(value), JSON.stringify(value)).toBe(false);
    }
  });

  it("rejects non-strings and over-length addresses", () => {
    expect(isValidEmailAddress(undefined)).toBe(false);
    expect(isValidEmailAddress(null)).toBe(false);
    expect(isValidEmailAddress(42)).toBe(false);
    const longLocal = "a".repeat(MAX_EMAIL_ADDRESS_LENGTH);
    expect(isValidEmailAddress(`${longLocal}@example.com`)).toBe(false);
  });

  it("asserts senders and recipients without echoing values into errors", () => {
    expect(() => assertValidSender("noreply@example.com")).not.toThrow();
    expect(() => assertValidSender("bad sender")).toThrow(UziEmailConfigError);
    expect(() => assertValidSender("bad sender")).toThrow(/sender/i);
    expect(() => assertValidRecipient("recipient@example.com")).not.toThrow();
    try {
      assertValidRecipient("not-an-address");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).not.toContain("not-an-address");
    }
  });
});

describe("subject and body bounds", () => {
  it("requires a non-empty bounded subject without header injection", () => {
    expect(() => assertValidSubject("Hello there")).not.toThrow();
    expect(() => assertValidSubject("")).toThrow(UziEmailConfigError);
    expect(() => assertValidSubject("   ")).toThrow(UziEmailConfigError);
    expect(() => assertValidSubject("a".repeat(257))).toThrow(/bound/);
    expect(() => assertValidSubject("subject\r\nBcc: evil@example.com")).toThrow(/line breaks/i);
    expect(() => assertValidSubject(undefined)).toThrow(UziEmailConfigError);
  });

  it("requires at least one bounded body", () => {
    expect(() => assertValidBodies("text", undefined)).not.toThrow();
    expect(() => assertValidBodies(undefined, "<p>html</p>")).not.toThrow();
    expect(() => assertValidBodies(undefined, undefined)).toThrow(/text body, an HTML body, or both/i);
    expect(() => assertValidBodies("a".repeat(100_001), undefined)).toThrow(/bound/);
    expect(() => assertValidBodies(undefined, "<p>" + "a".repeat(250_001))).toThrow(/bound/);
    expect(() => assertValidBodies(42 as unknown as string, undefined)).toThrow(/string/);
  });
});