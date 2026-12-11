import type { UziEmailBranding } from "./config.js";

/** One rendered message: subject line plus both MIME alternatives. The HTML
 * part escapes every interpolated value; the text part carries the same
 * content for plain-text clients and accessibility tooling. */
export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape a value for HTML text or quoted-attribute contexts. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

const DISPLAY_NAME_MAX_LENGTH = 100;
const DEFAULT_APP_NAME = "the application";
const DEFAULT_ACCENT = "#0f62fe";

interface TemplateInput {
  /** The validated, safe action URL the template embeds. */
  url: string;
  /** Optional recipient display name; always escaped and length-bounded. */
  name?: string | null;
  branding?: UziEmailBranding;
}

interface TemplateCopy {
  /** <title>/<h1> and the subject-verb phrase. */
  heading: string;
  /** Action-link accessible name and CTA copy. */
  action: string;
  /** One-sentence explanation above the action link. */
  intro: string;
  /** Closing reassurance for users who did not request the message. */
  ignore: string;
  /** Subject line suffix. */
  subject: string;
}

const VERIFICATION_COPY: TemplateCopy = {
  heading: "Verify your email address",
  action: "Verify email address",
  intro: "Confirm this address belongs to you to finish creating your account.",
  ignore: "If you did not create an account, you can safely ignore this email.",
  subject: "verify your email address",
};

const PASSWORD_RESET_COPY: TemplateCopy = {
  heading: "Reset your password",
  action: "Choose a new password",
  intro: "We received a request to reset your password. This link can only be used once.",
  ignore: "If you did not request a password reset, no action is needed and your password stays unchanged.",
  subject: "reset your password",
};

function render(input: TemplateInput, copy: TemplateCopy): RenderedEmail {
  const appName = input.branding?.appName?.trim() || DEFAULT_APP_NAME;
  const accent = input.branding?.accentColor ?? DEFAULT_ACCENT;
  const logoUrl = input.branding?.logoUrl;
  const supportEmail = input.branding?.supportEmail;
  const displayName = input.name && input.name.trim() !== ""
    ? input.name.replace(/[\x00-\x1f\x7f]/g, "").slice(0, DISPLAY_NAME_MAX_LENGTH)
    : "";
  const greetingName = escapeHtml(displayName);
  const url = input.url;
  const subject = `${appName}: ${copy.subject}`;

  const text = [
    displayName === "" ? "Hello," : `Hi ${displayName},`,
    "",
    `${copy.heading} for ${appName}.`,
    copy.intro,
    "",
    `Open this link to ${copy.action.toLowerCase()}:`,
    url,
    "",
    copy.ignore,
    "",
    `— ${appName}`,
    ...(supportEmail ? [`Questions? ${supportEmail}`] : []),
  ].join("\n");

  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="" width="180" style="display:block;border:0;max-width:180px;height:auto;" />`
    : "";
  const footer = [
    `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#555555;">${escapeHtml(appName)}</p>`,
    ...(supportEmail
      ? [`<p style="margin:4px 0 0;font-size:13px;line-height:1.5;color:#555555;">Questions? <a href="mailto:${escapeHtml(supportEmail)}" style="color:#555555;">${escapeHtml(supportEmail)}</a></p>`]
      : []),
  ].join("\n          ");

  const html = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${escapeHtml(copy.heading)}</title>`,
    "</head>",
    // Preheader text shown by clients that render one; visually hidden.
    '<body style="margin:0;padding:0;background-color:#f4f4f5;">',
    `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(copy.intro)}</div>`,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:32px 12px;">',
    "<tr>",
    '<td align="center">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;padding:32px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;">',
    "<tr>",
    "<td>",
    ...(logo ? [`          ${logo}`, ""] : []),
    `<h1 style="margin:16px 0 8px;font-size:22px;line-height:1.3;color:#111111;">${escapeHtml(copy.heading)}</h1>`,
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#111111;">${displayName === "" ? "Hello," : `Hi ${greetingName},`}</p>`,
    `<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#111111;">${escapeHtml(copy.intro)}</p>`,
    `<p style="margin:0 0 24px;">`,
    `<a href="${escapeHtml(url)}" style="display:inline-block;background-color:${escapeHtml(accent)};color:#ffffff;font-size:15px;font-weight:600;line-height:1;text-decoration:none;padding:12px 20px;border-radius:6px;">${escapeHtml(copy.action)}</a>`,
    "</p>",
    `<p style="margin:0 0 24px;font-size:13px;line-height:1.6;color:#555555;">If the button does not work, paste this address into your browser:<br /><span style="word-break:break-all;">${escapeHtml(url)}</span></p>`,
    `<p style="margin:0;font-size:13px;line-height:1.6;color:#555555;">${escapeHtml(copy.ignore)}</p>`,
    "</td>",
    "</tr>",
    "<tr>",
    `<td style="padding-top:8px;">${footer}</td>`,
    "</tr>",
    "</table>",
    "</td>",
    "</tr>",
    "</table>",
    "</body>",
    "</html>",
  ].join("\n");

  return { subject, text, html };
}

/** Accessible verification email: plain text plus escaped HTML, with an
 * app-configurable brand and the application's own verified action URL.
 * Validate `url` first (see `parseSafeEmailUrl`); it is escaped here
 * regardless. */
export function renderVerificationEmail(input: TemplateInput): RenderedEmail {
  return render(input, VERIFICATION_COPY);
}

/** Accessible password-reset email: plain text plus escaped HTML, with an
 * app-configurable brand and the application's own verified action URL.
 * Validate `url` first (see `parseSafeEmailUrl`); it is escaped here
 * regardless. Tokens are never placed in the subject. */
export function renderPasswordResetEmail(input: TemplateInput): RenderedEmail {
  return render(input, PASSWORD_RESET_COPY);
}