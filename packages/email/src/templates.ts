import { parseTrustedEmailUrl, type ParseTrustedEmailUrlOptions } from "./links.js";
import { UziEmailConfigError } from "./errors.js";
import { MAX_APP_NAME_LENGTH, MAX_URL_LENGTH } from "./validation.js";

/**
 * Escape a value for safe embedding in HTML text nodes and double-quoted
 * attributes. Exported so applications rendering their own bodies reuse the
 * exact same escaping instead of hand-rolling it.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Application-owned branding rendered into every template. Uzi ships no
 * brand defaults: the app owns its name and support link.
 */
export interface UziEmailBranding {
  /** Bounded, non-empty product name; escaped everywhere it is rendered. */
  appName: string;
  /**
   * Optional support link; validated with the same trusted-URL rules as the
   * action link, so the loopback opt-in and any configured trusted-origin
   * allowlist apply to it as well.
   */
  supportUrl?: string;
}

/** A fully rendered message: subject plus both body representations. */
export interface UziEmailRendered {
  subject: string;
  text: string;
  html: string;
}

export interface BuildEmailOptions extends ParseTrustedEmailUrlOptions {
  branding: UziEmailBranding;
  /**
   * The single-use link the auth library generated for this request. It is
   * validated as a trusted URL here (https by default) before being embedded
   * in either body.
   */
  url: string;
}

interface TemplateContent {
  kind: "verification" | "password-reset";
}

function assertValidBranding(
  branding: UziEmailBranding,
  options: ParseTrustedEmailUrlOptions,
): { appName: string; supportUrl?: string } {
  const appName = typeof branding?.appName === "string" ? branding.appName.trim() : "";
  if (appName.length === 0) {
    throw new UziEmailConfigError("Email branding requires a non-empty app name");
  }
  if (appName.length > MAX_APP_NAME_LENGTH) {
    throw new UziEmailConfigError(`Email app name exceeds the ${MAX_APP_NAME_LENGTH} character bound`);
  }
  // eslint-disable-next-line no-control-regex
  if (/[\r\n\0]/.test(appName)) {
    throw new UziEmailConfigError("Email app name must not contain line breaks or NUL characters");
  }
  const supportUrl = branding.supportUrl;
  if (supportUrl !== undefined && supportUrl !== "") {
    // Validated eagerly with the same options as every action link, so the
    // loopback opt-in and any trusted-origin allowlist apply here too; the
    // normalized href is what gets embedded.
    return { appName, supportUrl: parseTrustedEmailUrl(supportUrl, options).href };
  }
  return { appName };
}

function layout(input: {
  subject: string;
  heading: string;
  intro: string;
  actionLabel: string;
  url: string;
  footerNote: string;
  supportLine?: string;
}): string {
  const { subject, heading, intro, actionLabel, url, footerNote, supportLine } = input;
  const safeUrl = escapeHtml(url);
  const support = supportLine
    ? `
              <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#52525b;">${supportLine}</p>`
    : "";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f5;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;background-color:#ffffff;border-radius:8px;padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
            <tr>
              <td>
                <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#18181b;">${escapeHtml(heading)}</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#3f3f46;">${escapeHtml(intro)}</p>
                <p style="margin:0 0 16px;">
                  <a href="${safeUrl}" style="display:inline-block;background-color:#18181b;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;line-height:1;padding:12px 20px;border-radius:6px;">${escapeHtml(actionLabel)}</a>
                </p>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#52525b;word-break:break-all;">If the button does not work, paste this link into your browser:</p>
                <p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:#52525b;word-break:break-all;"><a href="${safeUrl}" style="color:#1d4ed8;">${safeUrl}</a></p>
                <p style="margin:0;font-size:13px;line-height:1.5;color:#52525b;">${escapeHtml(footerNote)}</p>${support}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

function render(options: BuildEmailOptions, content: TemplateContent): UziEmailRendered {
  // Branding links are validated with the exact same options as the action
  // link: loopback opt-in and trusted-origin allowlist apply to both.
  const branding = assertValidBranding(options.branding, options);
  const url = parseTrustedEmailUrl(options.url, options);
  if (typeof url.href !== "string" || url.href.length > MAX_URL_LENGTH) {
    throw new UziEmailConfigError(`Email link exceeds the ${MAX_URL_LENGTH} character bound`);
  }
  const app = branding.appName;
  const supportLine = branding.supportUrl
    ? `Need help? <a href="${escapeHtml(branding.supportUrl)}" style="color:#1d4ed8;">Contact ${escapeHtml(app)} support</a>.`
    : undefined;

  if (content.kind === "verification") {
    const subject = `Verify your ${app} email address`;
    return {
      subject,
      text: [
        `Verify your ${app} email address`,
        "",
        url.href,
        "",
        `If you did not create a ${app} account, you can ignore this message.`,
      ].join("\n"),
      html: layout({
        subject,
        heading: `Verify your email address`,
        // Auth-neutral copy: confirm the address without promising what
        // verification unlocks; gating policy stays application-owned.
        intro: `Thanks for using ${app}. Please confirm this email address.`,
        actionLabel: "Verify email address",
        url: url.href,
        footerNote: `If you did not create a ${app} account, you can ignore this message.`,
        supportLine,
      }),
    };
  }

  const subject = `Reset your ${app} password`;
  return {
    subject,
    text: [
      `Reset your ${app} password`,
      "",
      url.href,
      "",
      "If you did not request this, you can ignore this message. The link expires on its own and stops working after use.",
    ].join("\n"),
    html: layout({
      subject,
      heading: "Reset your password",
      intro: `Use the button below to choose a new password for your ${app} account.`,
      actionLabel: "Reset password",
      url: url.href,
      footerNote: "If you did not request this, you can ignore this message. The link expires on its own and stops working after use.",
      supportLine,
    }),
  };
}

/** Render the verification email: plain text plus escaped, accessible HTML. */
export function buildVerificationEmail(options: BuildEmailOptions): UziEmailRendered {
  return render(options, { kind: "verification" });
}

/** Render the password-reset email: plain text plus escaped, accessible HTML. */
export function buildPasswordResetEmail(options: BuildEmailOptions): UziEmailRendered {
  return render(options, { kind: "password-reset" });
}