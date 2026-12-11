/**
 * Optional server-side transactional email for Uzi applications, delivered
 * through the application's own native Cloudflare Email Sending binding.
 *
 * This module ships no runtime dependency, no provider SDK and no client
 * code: the application declares the `send_email` binding in its own
 * Wrangler configuration and injects the binding value here. Outbound Email
 * Sending only — this is not inbound email routing.
 *
 * The application owns everything security- or brand-relevant: the binding,
 * the sender address, branding, link URLs, secrets and its auth policy. This
 * module contributes shared sender/configuration validation, bounded inputs,
 * typed failures, accessible templates and Better Auth callback helpers.
 *
 * Guarantees:
 * - missing/invalid bindings and invalid senders fail closed with
 *   {@link UziEmailConfigError}
 * - rejected sends surface {@link UziEmailDeliveryError}; delivery is never
 *   claimed on rejection
 * - recipients, tokens, links and message bodies are never logged, and
 *   error messages never carry them
 * - exactly one delivery attempt per send: no automatic retry, no
 *   duplicate sends
 */
export {
  UziEmailConfigError,
  UziEmailDeliveryError,
} from "./errors.js";
export {
  isValidEmailAddress,
  isValidEmailSender,
  MAX_APP_NAME_LENGTH,
  MAX_EMAIL_ADDRESS_LENGTH,
  MAX_HTML_LENGTH,
  MAX_SUBJECT_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_URL_LENGTH,
} from "./validation.js";
export {
  isSendEmailBinding,
  type SendEmailBinding,
  type SendEmailBindingMessage,
  type SendEmailResult,
} from "./binding.js";
export {
  createEmailTransport,
  type CreateEmailTransportConfig,
  type UziEmailOutboundMessage,
  type UziEmailTransport,
} from "./transport.js";
export {
  parseTrustedEmailOrigin,
  parseTrustedEmailUrl,
  type ParseTrustedEmailOriginOptions,
  type ParseTrustedEmailUrlOptions,
  type TrustedEmailOrigin,
} from "./links.js";
export {
  buildPasswordResetEmail,
  buildVerificationEmail,
  escapeHtml,
  type BuildEmailOptions,
  type UziEmailBranding,
  type UziEmailRendered,
} from "./templates.js";
export {
  createAuthEmailCallbacks,
  createPasswordResetEmailSender,
  createVerificationEmailSender,
  type CreateAuthEmailSendersOptions,
  type UziAuthEmailContext,
  type UziAuthEmailSender,
  type UziAuthEmailUser,
} from "./auth-helpers.js";