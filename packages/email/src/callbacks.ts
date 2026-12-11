import { UziEmailConfigError } from "./errors.js";
import type { UziEmailSender } from "./transport.js";
import {
  renderPasswordResetEmail,
  renderVerificationEmail,
  type UziEmailBranding,
} from "./templates.js";

/**
 * Structural context shapes matching the Better Auth email callbacks that
 * these helpers adapt. They are declared structurally so the module keeps
 * its zero-runtime-dependency design: the application injects Better Auth,
 * and Uzi never imports it. The library passes the user, the absolute link
 * and (in some versions) the raw token; the token is already embedded in
 * the link, so these helpers never read, store or log it.
 */
export interface UziVerificationEmailContext {
  user: { email: string };
  url: string;
  token?: string;
}

export interface UziResetPasswordEmailContext {
  user: { email: string };
  url: string;
  token?: string;
}

export interface UziEmailCallbackConfig {
  /** The validated sender built by `createUziEmailSender`. */
  sender: UziEmailSender;
  /** App-owned branding shown in the message copy. */
  branding: UziEmailBranding;
  /** Exact origins the message link may point at. */
  trustedOrigins: readonly string[];
  /** Allow plain HTTP loopback development links; opt-in. */
  allowInsecureLoopback?: boolean;
}

function requireCallbackConfig(config: UziEmailCallbackConfig): void {
  if (!config.sender || typeof config.sender.send !== "function") {
    throw new UziEmailConfigError(
      "email callbacks require a sender built by createUziEmailSender",
    );
  }
  if (!Array.isArray(config.trustedOrigins) || config.trustedOrigins.length === 0) {
    throw new UziEmailConfigError(
      "email callbacks require at least one trusted origin for message links",
    );
  }
}

/**
 * Adapt the verification renderer to the Better Auth `sendVerificationEmail`
 * callback shape: render the trusted, escaped message and deliver it through
 * the injected sender.
 *
 * Library semantics are preserved exactly: a rejected delivery throws, and
 * the helper neither swallows the error nor retries. When Better Auth
 * triggers the callback in the background (sign-up), the failed send leaves
 * the account pending-unverified and the request still completes; the
 * application's resend flow and verification stay the enforcement point.
 * This helper makes no application authorization decision: whether a
 * pending-unverified account may access a feature is the application's
 * policy, unchanged by this module.
 */
export function createVerificationEmailCallback(
  config: UziEmailCallbackConfig,
): (context: UziVerificationEmailContext) => Promise<void> {
  requireCallbackConfig(config);
  return async (context: UziVerificationEmailContext) => {
    const content = renderVerificationEmail({
      url: context.url,
      branding: config.branding,
      trustedOrigins: config.trustedOrigins,
      allowInsecureLoopback: config.allowInsecureLoopback,
    });
    await config.sender.send({
      to: context.user.email,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  };
}

/**
 * Adapt the password-reset renderer to the Better Auth `sendResetPassword`
 * callback shape. Same semantics as the verification callback: a rejected
 * delivery throws to the library, no retry happens here, and the reset
 * token is never read, stored or logged.
 */
export function createPasswordResetEmailCallback(
  config: UziEmailCallbackConfig,
): (context: UziResetPasswordEmailContext) => Promise<void> {
  requireCallbackConfig(config);
  return async (context: UziResetPasswordEmailContext) => {
    const content = renderPasswordResetEmail({
      url: context.url,
      branding: config.branding,
      trustedOrigins: config.trustedOrigins,
      allowInsecureLoopback: config.allowInsecureLoopback,
    });
    await config.sender.send({
      to: context.user.email,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  };
}