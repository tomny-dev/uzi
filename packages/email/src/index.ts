/**
 * Optional server-side transactional email delivery for Uzi applications.
 *
 * This module delivers verification and password-reset email through the
 * native Cloudflare Email Sending binding (the outbound `send_email`
 * binding — not inbound email routing) via an injected typed transport. It
 * ships no provider SDK, no runtime dependency and is never imported by the
 * UI entry points. The application owns the binding, sender address,
 * branding, trusted URLs, templates' copy and every retry decision; Uzi
 * owns none of them.
 *
 * Guarantees:
 * - shared sender and configuration validation with bounded inputs
 * - typed failures for missing/invalid bindings and rejected sends; a
 *   rejection is never reported as delivery
 * - exactly one binding call per send: no automatic duplicate sends
 * - no logging of recipients, tokens, links or message bodies anywhere
 * - accessible plain-text and escaped-HTML templates with configurable
 *   branding, and message links restricted to trusted origins
 */
export {
  UziEmailConfigError,
  UziEmailDeliveryError,
} from "./errors.js";
export {
  isValidEmailSender,
  parseEmailSender,
  MAX_EMAIL_ADDRESS_LENGTH,
} from "./sender.js";
export {
  createUziEmailSender,
  isSendEmailBinding,
  requireSendEmailBinding,
  type UziEmailDeliveryResult,
  type UziEmailLimits,
  type UziEmailMessage,
  type UziEmailSender,
  type UziEmailSenderConfig,
  type UziSendEmailBinding,
} from "./transport.js";
export {
  assertTrustedEmailUrl,
  isLoopbackHost,
  parseTrustedEmailOrigin,
  type TrustedEmailOrigin,
  type TrustedEmailUrlOptions,
} from "./urls.js";
export {
  escapeHtml,
  renderPasswordResetEmail,
  renderVerificationEmail,
  MAX_APP_NAME_LENGTH,
  type UziEmailBranding,
  type UziEmailContent,
} from "./templates.js";
export {
  createPasswordResetEmailCallback,
  createVerificationEmailCallback,
  type UziEmailCallbackConfig,
  type UziResetPasswordEmailContext,
  type UziVerificationEmailContext,
} from "./callbacks.js";