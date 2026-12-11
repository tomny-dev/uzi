// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderPasswordResetEmail, renderVerificationEmail } from "./templates.js";

const URL = "https://app.example.com/api/auth/verify-email?token=secret-token-value";

describe("verification template", () => {
  it("renders subject, plain text and HTML with the action URL", () => {
    const rendered = renderVerificationEmail({ url: URL });
    expect(rendered.subject).toContain("verify your email address");
    expect(rendered.text).toContain(URL);
    expect(rendered.text).toContain("Verify your email address");
    expect(rendered.html).toContain(`href="${URL}"`);
    expect(rendered.html).toContain("Verify email address");
  });

  it("produces an accessible HTML document", () => {
    const { html } = renderVerificationEmail({ url: URL });
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("<h1");
    expect(html).toContain('<meta charset="utf-8" />');
    expect(html).toContain('role="presentation"');
  });

  it("escapes hostile display names in HTML but keeps them in plain text", () => {
    const name = '<script>alert("xss")</script> & "quotes"';
    const { text, html } = renderVerificationEmail({ url: URL, name });
    expect(text).toContain(name);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp;");
    expect(html).toContain("&quot;");
  });

  it("strips control characters from display names", () => {
    const { text, html } = renderVerificationEmail({ url: URL, name: "Bob\nBcc:evil" });
    expect(text).not.toContain("\nBcc");
    expect(text).toContain("BobBcc:evil");
    expect(html).toContain("BobBcc:evil");
  });

  it("bounds very long display names", () => {
    const { text } = renderVerificationEmail({ url: URL, name: "x".repeat(500) });
    expect(text).toContain("x".repeat(100));
    expect(text).not.toContain("x".repeat(101));
  });

  it("escapes URLs that try to break out of the href attribute", () => {
    const hostile = `https://app.example.com/v?a=1"onmouseover="alert(1)`;
    const { html } = renderVerificationEmail({ url: hostile });
    expect(html).not.toContain('"onmouseover="alert(1)');
    expect(html).toContain("&quot;onmouseover=&quot;alert(1)");
  });
});

describe("password-reset template", () => {
  it("renders reset copy and never places tokens in the subject", () => {
    const url = "https://app.example.com/api/auth/reset-password?token=top-secret-token";
    const rendered = renderPasswordResetEmail({ url, name: "Sam" });
    expect(rendered.subject).not.toContain("top-secret-token");
    expect(rendered.text).toContain(url);
    expect(rendered.text).toContain("Hi Sam,");
    expect(rendered.html).toContain("Reset your password");
  });
});

describe("branding in templates", () => {
  it("uses the app name in copy and the subject", () => {
    const rendered = renderVerificationEmail({
      url: URL,
      branding: { appName: "Example App", supportEmail: "support@example.com", accentColor: "#111111" },
    });
    expect(rendered.subject).toContain("Example App");
    expect(rendered.text).toContain("for Example App");
    expect(rendered.text).toContain("support@example.com");
    expect(rendered.html).toContain("#111111");
    expect(rendered.html).toContain("Example App");
  });

  it("falls back to neutral defaults without branding", () => {
    const rendered = renderVerificationEmail({ url: URL });
    expect(rendered.subject).toContain("the application");
    expect(rendered.html).toContain("#0f62fe");
  });

  it("renders and escapes the logo URL", () => {
    const rendered = renderVerificationEmail({
      url: URL,
      branding: { logoUrl: `https://cdn.example.com/logo.png?a=1&b=2` },
    });
    expect(rendered.html).toContain('src="https://cdn.example.com/logo.png?a=1&amp;b=2"');
    expect(rendered.html).toContain('alt=""');
  });

  it("escapes hostile app names", () => {
    const rendered = renderVerificationEmail({
      url: URL,
      branding: { appName: `<img src=x onerror="alert(1)">` },
    });
    expect(rendered.html).not.toContain("<img src=x");
    expect(rendered.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });
});