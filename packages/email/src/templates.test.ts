import { describe, expect, it } from "vitest";
import { UziEmailConfigError } from "./errors.js";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  escapeHtml,
} from "./templates.js";

const BRANDING = { appName: "Example App", supportUrl: "https://support.example.com" };
const URL_VALUE = "https://app.example.com/api/auth/verify-email?token=abc123&next=%2Fhome";

describe("escapeHtml", () => {
  it("escapes every context-breaking character", () => {
    expect(escapeHtml(`<script>alert("x")</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    );
    expect(escapeHtml("a & b")).toBe("a &amp; b");
    expect(escapeHtml("it's")).toBe("it&#39;s");
  });
});

describe("buildVerificationEmail", () => {
  const rendered = buildVerificationEmail({ branding: BRANDING, url: URL_VALUE });

  it("renders subject, plain text and HTML carrying the link", () => {
    expect(rendered.subject).toBe("Verify your Example App email address");
    expect(rendered.text).toContain(URL_VALUE);
    expect(rendered.text).toContain("Verify your Example App email address");
    // HTML embeds the entity-encoded form of the same link.
    expect(rendered.html).toContain("token=abc123&amp;next=%2Fhome");
    expect(rendered.html).toMatch(/<html lang="en">/);
    expect(rendered.html).toContain("Verify email address");
  });

  it("escapes the link in HTML attributes and text", () => {
    // The ampersand in the query string must be entity-encoded in HTML.
    expect(rendered.html).toContain("token=abc123&amp;next=%2Fhome");
    expect(rendered.html).not.toContain("token=abc123&next");
    // The plain-text alternative keeps the raw URL for clients that strip HTML.
    expect(rendered.text).not.toContain("&amp;");
  });

  it("renders the configurable support link and brand name", () => {
    expect(rendered.html).toContain("https://support.example.com");
    expect(rendered.html).toContain("Contact Example App support");
  });

  it("rejects unsafe or unbounded branding", () => {
    expect(() =>
      buildVerificationEmail({ branding: { appName: "" }, url: URL_VALUE }),
    ).toThrow(UziEmailConfigError);
    expect(() =>
      buildVerificationEmail({ branding: { appName: "a".repeat(101) }, url: URL_VALUE }),
    ).toThrow(/bound/);
    expect(() =>
      buildVerificationEmail({
        branding: { appName: "Evil\nBcc: x@example.com" },
        url: URL_VALUE,
      }),
    ).toThrow(/line breaks/i);
    expect(() =>
      buildVerificationEmail({
        branding: { appName: "App", supportUrl: "javascript:alert(1)" },
        url: URL_VALUE,
      }),
    ).toThrow(UziEmailConfigError);
  });

  it("escapes a branding name that carries markup", () => {
    const hostile = buildVerificationEmail({
      branding: { appName: `<script>alert("x")</script>` },
      url: URL_VALUE,
    });
    expect(hostile.html).not.toContain("<script>");
    expect(hostile.html).toContain("&lt;script&gt;");
    // Plain text keeps the literal name; subjects are never HTML-parsed.
    expect(hostile.text).toContain(`<script>alert("x")</script>`);
  });

  it("rejects unsafe links without echoing the link", () => {
    const secretUrl = "https://app.example.com/verify?token=top-secret";
    try {
      buildVerificationEmail({ branding: BRANDING, url: secretUrl.replace("https://", "javascript:") });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(UziEmailConfigError);
      expect((error as Error).message).not.toContain("top-secret");
    }
  });

  it("keeps loopback http links behind the explicit development opt-in", () => {
    const loopback = "http://localhost:3000/api/auth/verify-email?token=abc";
    expect(() => buildVerificationEmail({ branding: BRANDING, url: loopback })).toThrow(/https/i);
    const renderedLocal = buildVerificationEmail({
      branding: BRANDING,
      url: loopback,
      allowInsecureLoopback: true,
    });
    expect(renderedLocal.text).toContain(loopback);
  });
});

describe("buildPasswordResetEmail", () => {
  const rendered = buildPasswordResetEmail({ branding: BRANDING, url: URL_VALUE });

  it("renders subject, plain text and HTML carrying the link", () => {
    expect(rendered.subject).toBe("Reset your Example App password");
    expect(rendered.text).toContain(URL_VALUE);
    expect(rendered.html).toContain("token=abc123&amp;next=%2Fhome");
    expect(rendered.html).toContain("Reset password");
    expect(rendered.text).toMatch(/expires on its own/i);
  });

  it("produces a standalone document with a title", () => {
    expect(rendered.html.trimStart().startsWith("<!doctype html>")).toBe(true);
    expect(rendered.html).toContain(`<title>${escapeHtml(rendered.subject)}</title>`);
  });
});