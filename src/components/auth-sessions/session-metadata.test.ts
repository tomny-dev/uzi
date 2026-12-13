import { describe, expect, it } from "vitest";
import {
  describeUserAgent,
  formatSessionTimestamp,
  hasDeviceLabel,
  sessionHeading,
} from "./session-metadata";

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Synthetic Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36";
const IOS_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.0.0 Mobile/15E148 Safari/604.1";
const IOS_FIREFOX =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/123.0 Mobile/15E148 Safari/604.1";
const IOS_EDGE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FBDT/123.0 EdgiOS/123.0 Mobile/15E148 Safari/604.1";
const WINDOWS_EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0";
const WINDOWS_FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0";
const ANDROID_FIREFOX =
  "Mozilla/5.0 (Android 14; Mobile; rv:123.0) Gecko/123.0 Firefox/123.0";
const MACOS_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const CROS_CHROME = "Mozilla/5.0 (X11; CrOS x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

describe("describeUserAgent", () => {
  it("derives concise browser/platform labels for common user agents", () => {
    expect(describeUserAgent(ANDROID_CHROME)).toBe("Chrome on Android");
    expect(describeUserAgent(IOS_SAFARI)).toBe("Safari on iOS");
    expect(describeUserAgent(IOS_CHROME)).toBe("Chrome on iOS");
    expect(describeUserAgent(IOS_FIREFOX)).toBe("Firefox on iOS");
    expect(describeUserAgent(IOS_EDGE)).toBe("Edge on iOS");
    expect(describeUserAgent(WINDOWS_EDGE)).toBe("Edge on Windows");
    expect(describeUserAgent(WINDOWS_FIREFOX)).toBe("Firefox on Windows");
    expect(describeUserAgent(ANDROID_FIREFOX)).toBe("Firefox on Android");
    expect(describeUserAgent(MACOS_SAFARI)).toBe("Safari on macOS");
    expect(describeUserAgent(CROS_CHROME)).toBe("Chrome on ChromeOS");
  });

  it("prefers branded engines over the generic tokens they contain", () => {
    const opera =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 OPR/109.0.0.0";
    const samsung =
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/121.0.0.0 Mobile Safari/537.36";
    expect(describeUserAgent(opera)).toBe("Opera on Windows");
    expect(describeUserAgent(samsung)).toBe("Samsung Internet on Android");
  });

  it("returns a single token when only one side is recognizable", () => {
    expect(describeUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko)")).toBe("Linux");
    expect(describeUserAgent("Chrome/123.0.0.0")).toBe("Chrome");
  });

  it("returns an empty string for unknown, malformed or missing user agents", () => {
    expect(describeUserAgent("unrecognized-" + "x".repeat(2048))).toBe("");
    expect(describeUserAgent("not a real agent")).toBe("");
    expect(describeUserAgent(null)).toBe("");
    expect(describeUserAgent(undefined)).toBe("");
    expect(describeUserAgent("")).toBe("");
  });
});

describe("sessionHeading", () => {
  it("preserves explicit application labels exactly", () => {
    expect(sessionHeading("MacBook Pro · Chrome", ANDROID_CHROME)).toBe("MacBook Pro · Chrome");
    expect(sessionHeading("Edge on Windows", IOS_SAFARI)).toBe("Edge on Windows");
  });

  it("falls back to the concise user-agent label, then the unknown-device label", () => {
    expect(sessionHeading(undefined, ANDROID_CHROME)).toBe("Chrome on Android");
    expect(sessionHeading("", IOS_SAFARI)).toBe("Safari on iOS");
    expect(sessionHeading("   ", WINDOWS_EDGE)).toBe("Edge on Windows");
    expect(sessionHeading(undefined, "unrecognized-agent")).toBe("Unknown device");
    expect(sessionHeading(undefined, null)).toBe("Unknown device");
  });
});

describe("hasDeviceLabel", () => {
  it("treats missing, empty and whitespace-only labels as absent", () => {
    expect(hasDeviceLabel(undefined)).toBe(false);
    expect(hasDeviceLabel("")).toBe(false);
    expect(hasDeviceLabel("   ")).toBe(false);
    expect(hasDeviceLabel("Current device")).toBe(true);
  });
});

describe("formatSessionTimestamp", () => {
  const iso = "2026-12-01T09:30:00.000Z";

  it("renders deterministic UTC with a clear timezone when no local formatter exists", () => {
    expect(formatSessionTimestamp(iso, null)).toBe("Dec 1, 2026 09:30 UTC");
    expect(formatSessionTimestamp("2026-12-01T09:30:00+05:00", null)).toBe("Dec 1, 2026 04:30 UTC");
    expect(formatSessionTimestamp("2026-12-01T09:30:00-05:00", null)).toBe("Dec 1, 2026 14:30 UTC");
  });

  it("uses the supplied local formatter with a timezone name", () => {
    const formatter = {
      format: (date: Date) => `LOCAL(${date.toISOString()})`,
    } as unknown as Intl.DateTimeFormat;
    expect(formatSessionTimestamp(iso, formatter)).toBe("LOCAL(2026-12-01T09:30:00.000Z)");
  });

  it("delegates to a real Intl formatter when one is supplied", () => {
    const formatter = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
      timeZone: "America/New_York",
    });
    const rendered = formatSessionTimestamp(iso, formatter);
    expect(rendered).toMatch(/Dec 1, 2026/);
    expect(rendered).toMatch(/4:30\s*AM EST$/);
  });

  it("falls back to deterministic rendering when the formatter fails", () => {
    const throwing = {
      format: () => {
        throw new Error("unavailable");
      },
    } as unknown as Intl.DateTimeFormat;
    expect(formatSessionTimestamp(iso, throwing)).toBe("Dec 1, 2026 09:30 UTC");
  });

  it("returns the raw value for invalid dates instead of crashing", () => {
    expect(formatSessionTimestamp("not-a-date", null)).toBe("not-a-date");
    expect(formatSessionTimestamp("2026-13-01T09:30:00Z", null)).toBe("2026-13-01T09:30:00Z");
    expect(formatSessionTimestamp("", null)).toBe("");
    const formatter = new Intl.DateTimeFormat("en-US", { timeZone: "UTC" });
    expect(formatSessionTimestamp("not-a-date", formatter)).toBe("not-a-date");
  });
});
