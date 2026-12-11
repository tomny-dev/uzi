/**
 * Optional server-side transactional email for Uzi applications.
 *
 * This module ships no runtime dependency and no provider SDK: delivery goes
 * through the application's native Cloudflare Email Sending (`send_email`)
 * binding, injected as a typed transport. Uzi owns none of the delivery
 * configuration: the application owns the binding name, its allowed
 * sender/destination policy, the sender address, branding, action URLs and
 * all secrets. This is outbound Email Sending only; inbound email routing is
 * a different Cloudflare product and is out of scope.
 *
 * Guarantees:
 * - shared sender/configuration validation with bounded inputs and safe
 *   errors that never echo values, recipients, tokens, links or bodies
 * - missing/invalid bindings and rejected sends surface typed failures; a
 *   resolved send is the only proof of delivery
 * - every send is single-attempt: no retry, queueing or duplicate sends
 * - reusable accessible verification and password-reset templates with
 *   plain-text plus escaped-HTML parts, configurable branding and safe
 *   trusted URLs
 *
 * This module never changes an application's authentication policy. Better
 * Auth creates the account when signup succeeds regardless of email
 * delivery; whether unverified accounts may access features stays an
 * application decision (see docs/guides/transactional-email.md).
 */
export {
  UziEmailConfigError,
  MissingEmailBindingError,
  UziEmailSendError,
  type UziEmailSendFailureReason,
} from "./errors.js";
export {
  requireEmailBinding,
  type UziEmailMessage,
  type UziEmailTransport,
} from "./transport.js";
export {
  EMAIL_ADDRESS_MAX_LENGTH,
  EMAIL_LOCAL_PART_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  EMAIL_TEXT_MAX_LENGTH,
  EMAIL_HTML_MAX_LENGTH,
  EMAIL_URL_MAX_LENGTH,
  EMAIL_BRANDING_NAME_MAX_LENGTH,
  EMAIL_LOGO_URL_MAX_LENGTH,
  EMAIL_HEADER_MAX_COUNT,
  EMAIL_HEADER_NAME_MAX_LENGTH,
  EMAIL_HEADER_VALUE_MAX_LENGTH,
  isLoopbackHost,
  isValidEmailAddress,
  parseSafeEmailUrl,
  requireValidEmailAddress,
  validateBranding,
  type SafeUrlOptions,
  type UziEmailBranding,
} from "./config.js";
export {
  renderVerificationEmail,
  renderPasswordResetEmail,
  type RenderedEmail,
} from "./templates.js";
export {
  createUziEmailSender,
  type UziEmailSender,
  type UziEmailSenderConfig,
  type UziEmailSendResult,
  type UziOutboundEmailInput,
  type UziEmailActionInput,
} from "./sender.js";
export {
  createVerificationEmailCallback,
  createPasswordResetEmailCallback,
  type UziEmailCallback,
  type UziEmailCallbackContext,
  type UziEmailCallbackUser,
} from "./callbacks.js";