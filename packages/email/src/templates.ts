import { UziEmailConfigError } from "./errors.js";
import { assertTrustedEmailUrl } from "./urls.js";

/** Longest accepted application name in template copy. */
export const MAX_APP_NAME_LENGTH = 100;

/**
 * Configurable, app-owned branding for message templates. Uzi owns no
 * brand: the application supplies the name shown in copy and, optionally,
 * its own support link.
 */
export interface UziEmailBranding {
  /** Application name shown in subject and body copy; required. */
  appName: string;
  /** Optional application-owned support link; must use a trusted origin. */
  supportUrl?: string;
}

export interface UziEmailContent {
  subject: string;
  text: string;
  html: string;
}

interface RenderOptions {
  /** The token-bearing message link to embed. */
  url: string;
  branding: UziEmailBranding;
  /** Exact origins the link may point at; at least one is required. */
  trustedOrigins: readonly string[];
  /** Allow plain HTTP loopback development links; opt-in. */
  allowInsecureLoopback?: boolean;
}

/** Escape a value for safe interpolation into HTML text and attributes. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function resolveBranding(branding: UziEmailBranding): { appName: string; supportUrl: string | undefined } {
  const appName = typeof branding.appName === "string" ? branding.appName.trim() : "";
  if (appName === "") {
    throw new UziEmailConfigError("email branding appName must be a non-empty string");
  }
  if (appName.length > MAX_APP_NAME_LENGTH) {
    throw new UziEmailConfigError(
      `email branding appName must be at most ${MAX_APP_NAME_LENGTH} characters`,
    );
  }
  return { appName, supportUrl: branding.supportUrl };
}

function buildText(parts: {
  heading: string;
  url: string;
  body: string;
  supportUrl: string | undefined;
}): string {
  const lines = [
    parts.heading,
    "",
    parts.url,
    "",
    parts.body,
    "If you did not request this, you can ignore this message.",
  ];
  if (parts.supportUrl) {
    lines.push("", `Need help? ${parts.supportUrl}`);
  }
  return lines.join("\n");
}

function buildHtml(parts: {
  heading: string;
  url: string;
  body: string;
  appName: string;
  supportUrl: string | undefined;
  linkLabel: string;
}): string {
  const heading = escapeHtml(parts.heading);
  const url = escapeHtml(parts.url);
  const body = escapeHtml(parts.body);
  const appName = escapeHtml(parts.appName);
  const linkLabel = escapeHtml(parts.linkLabel);
  const support = parts.supportUrl
    ? `<p>Need help? <a href="${escapeHtml(parts.supportUrl)}">${appName} support</a></p>`
    : "";
  // Accessible by construction: a real heading, a descriptive link label
  // (never "click here"), and the raw link visible as a plain-text fallback
  // for clients that do not render HTML or block links.
  return [
    `<div style="font-family:system-ui,sans-serif;line-height:1.5;color:#111827">`,
    `<h1 style="font-size:20px;margin:0 0 12px">${heading}</h1>`,
    `<p style="margin:0 0 12px"><a href="${url}" style="color:#1d4ed8">${linkLabel}</a></p>`,
    `<p style="margin:0 0 12px">If the link above does not work, paste this address into your browser:</p>`,
    `<p style="margin:0 0 12px;word-break:break-all"><a href="${url}" style="color:#1d4ed8">${url}</a></p>`,
    `<p style="margin:0 0 12px">${body}</p>`,
    `<p style="margin:0">If you did not request this, you can ignore this message.</p>`,
    support,
    `</div>`,
  ].join("\n");
}

/**
 * Render the email-verification message: plain text and escaped HTML with
 * the application's branding. The link is validated against the trusted
 * origin allowlist before it is embedded, so a misconfigured callback can
 * never email a link to an untrusted origin.
 */
export function renderVerificationEmail(options: RenderOptions): UziEmailContent {
  const { appName, supportUrl } = resolveBranding(options.branding);
  const url = assertTrustedEmailUrl(options.url, {
    allowedOrigins: options.trustedOrigins,
    allowInsecureLoopback: options.allowInsecureLoopback,
    field: "verification link",
  });
  if (supportUrl !== undefined) {
    assertTrustedEmailUrl(supportUrl, {
      allowedOrigins: options.trustedOrigins,
      allowInsecureLoopback: options.allowInsecureLoopback,
      field: "branding supportUrl",
    });
  }
  const heading = `Verify your ${appName} email address`;
  const body = "This link signs you in after verification and expires on its own.";
  return {
    subject: heading,
    text: buildText({ heading, url, body, supportUrl }),
    html: buildHtml({ heading, url, body, appName, supportUrl, linkLabel: `Verify your email address` }),
  };
}

/**
 * Render the password-reset message: plain text and escaped HTML with the
 * application's branding. Same trusted-link enforcement as verification;
 * the copy states that an unrequested message can be ignored and that the
 * password stays unchanged until the link is used.
 */
export function renderPasswordResetEmail(options: RenderOptions): UziEmailContent {
  const { appName, supportUrl } = resolveBranding(options.branding);
  const url = assertTrustedEmailUrl(options.url, {
    allowedOrigins: options.trustedOrigins,
    allowInsecureLoopback: options.allowInsecureLoopback,
    field: "reset link",
  });
  if (supportUrl !== undefined) {
    assertTrustedEmailUrl(supportUrl, {
      allowedOrigins: options.trustedOrigins,
      allowInsecureLoopback: options.allowInsecureLoopback,
      field: "branding supportUrl",
    });
  }
  const heading = `Reset your ${appName} password`;
  const body = "This link expires on its own and stays invalid after you use it. Your password stays unchanged until you use it.";
  return {
    subject: heading,
    text: buildText({ heading, url, body, supportUrl }),
    html: buildHtml({ heading, url, body, appName, supportUrl, linkLabel: "Choose a new password" }),
  };
}