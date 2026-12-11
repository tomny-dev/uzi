import { describe, expect, it } from "vitest";
import {
  UziEmailConfigError,
  escapeHtml,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from "./index.js";

const TRUSTED = ["https://app.example.com"];
const branding = { appName: "Example App" };
const verifyUrl = "https://app.example.com/verify-email?token=verify-token";

describe("renderVerificationEmail", () => {
  it("renders plain text and escaped HTML with the app branding", () => {
    const content = renderVerificationEmail({ url: verifyUrl, branding, trustedOrigins: TRUSTED });
    expect(content.subject).toBe("Verify your Example App email address");
    expect(content.text).toContain(verifyUrl);
    expect(content.text).toMatch(/^Verify your Example App email address\n\n/m);
    expect(content.text).toContain("If you did not request this, you can ignore this message.");
    expect(content.html).toContain(`href="${verifyUrl}"`);
    expect(content.html).toContain("Verify your Example App email address");
    // Accessible: descriptive link label and a visible plain-text fallback.
    expect(content.html).toContain("Verify your email address</a>");
    expect(content.html).not.toMatch(/>\s*click here\s*</i);
  });

  it("escapes hostile branding and link content instead of injecting markup", () => {
    const hostile = { appName: "Evil <script>alert(1)</script> & \"Co\"" };
    const content = renderVerificationEmail({
      url: "https://app.example.com/verify?a=1&b=2",
      branding: hostile,
      trustedOrigins: TRUSTED,
    });
    expect(content.html).not.toContain("<script>");
    expect(content.html).toContain("&lt;script&gt;");
    expect(content.html).toContain("&quot;Co&quot;");
    expect(content.html).toContain("a=1&amp;b=2");
    expect(content.subject).toContain("<script>"); // plain text keeps the literal name
    expect(content.text).not.toContain("<script>alert(1)</script>\n\n");
  });

  it("refuses untrusted links and invalid branding", () => {
    expect(() =>
      renderVerificationEmail({ url: "https://evil.example.com/v", branding, trustedOrigins: TRUSTED }),
    ).toThrow(UziEmailConfigError);
    expect(() =>
      renderVerificationEmail({ url: verifyUrl, branding: { appName: "  " }, trustedOrigins: TRUSTED }),
    ).toThrow(UziEmailConfigError);
    expect(() =>
      renderVerificationEmail({ url: verifyUrl, branding: { appName: "x".repeat(101) }, trustedOrigins: TRUSTED }),
    ).toThrow(UziEmailConfigError);
    expect(() =>
      renderVerificationEmail({ url: verifyUrl, branding, trustedOrigins: [] }),
    ).toThrow(UziEmailConfigError);
  });

  it("validates and renders the optional support link", () => {
    const withSupport = renderVerificationEmail({
      url: verifyUrl,
      branding: { appName: "Example App", supportUrl: "https://app.example.com/support" },
      trustedOrigins: TRUSTED,
    });
    expect(withSupport.text).toContain("https://app.example.com/support");
    expect(withSupport.html).toContain("https://app.example.com/support");
    expect(() =>
      renderVerificationEmail({
        url: verifyUrl,
        branding: { appName: "Example App", supportUrl: "https://evil.example.com/support" },
        trustedOrigins: TRUSTED,
      }),
    ).toThrow(UziEmailConfigError);
  });
});

describe("renderPasswordResetEmail", () => {
  it("renders recovery copy with the same escaping and trust rules", () => {
    const content = renderPasswordResetEmail({ url: verifyUrl, branding, trustedOrigins: TRUSTED });
    expect(content.subject).toBe("Reset your Example App password");
    expect(content.text).toContain(verifyUrl);
    expect(content.text).toContain("Your password stays unchanged until you use it.");
    expect(content.html).toContain("Choose a new password</a>");
    expect(content.html).not.toContain("<script>");
    expect(() =>
      renderPasswordResetEmail({ url: "https://evil.example.com/reset", branding, trustedOrigins: TRUSTED }),
    ).toThrow(UziEmailConfigError);
  });

  it("escapes HTML through the shared helper", () => {
    expect(escapeHtml("<b>")).toBe("&lt;b&gt;");
  });
});