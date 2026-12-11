import type { UziEmailTransport } from "./transport.js";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  type BuildEmailOptions,
  type UziEmailBranding,
} from "./templates.js";

/**
 * The user shape these helpers read from a Better Auth callback context.
 * Declared structurally so this module ships no runtime or type dependency
 * on Better Auth: the application injects its own pinned install, exactly
 * like the auth integration.
 */
export interface UziAuthEmailUser {
  email: string;
  name?: string | null;
}

/**
 * The callback context shape Better Auth passes to its email callbacks.
 * Helper return values are assignable to the pinned library's
 * `sendVerificationEmail` and `sendResetPassword` callback positions without
 * casts; a type-level test in this package proves the compatibility against
 * the pinned Better Auth types.
 */
export interface UziAuthEmailContext {
  user: UziAuthEmailUser;
  url: string;
  token?: string;
}

/**
 * A Better Auth-compatible email callback. It resolves only after the
 * platform accepted the message and rejects with the typed delivery or
 * configuration error otherwise: library semantics are preserved, because
 * the rejection propagates to Better Auth untouched and the library decides
 * how a failed background send is tolerated (see the transactional email
 * guide). These helpers never swallow errors, never retry and never log.
 */
export type UziAuthEmailSender = (context: UziAuthEmailContext) => Promise<void>;

export interface CreateAuthEmailSendersOptions
  extends Omit<BuildEmailOptions, "branding" | "url"> {
  branding: UziEmailBranding;
}

function senderFor(
  transport: UziEmailTransport,
  options: CreateAuthEmailSendersOptions,
  kind: "verification" | "password-reset",
): UziAuthEmailSender {
  return async (context: UziAuthEmailContext): Promise<void> => {
    const rendered =
      kind === "verification"
        ? buildVerificationEmail({ ...options, url: context.url })
        : buildPasswordResetEmail({ ...options, url: context.url });
    // Exactly one delivery attempt per callback invocation; rejections
    // propagate to the auth library untouched.
    await transport.send({
      to: context.user.email,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
  };
}

/**
 * Build a Better Auth `sendVerificationEmail` callback that renders the
 * shared verification template and delivers it through the injected
 * transport.
 */
export function createVerificationEmailSender(
  transport: UziEmailTransport,
  options: CreateAuthEmailSendersOptions,
): UziAuthEmailSender {
  return senderFor(transport, options, "verification");
}

/**
 * Build a Better Auth `sendResetPassword` callback that renders the shared
 * password-reset template and delivers it through the injected transport.
 */
export function createPasswordResetEmailSender(
  transport: UziEmailTransport,
  options: CreateAuthEmailSendersOptions,
): UziAuthEmailSender {
  return senderFor(transport, options, "password-reset");
}

/**
 * Both auth email callbacks in one object, ready to spread into the auth
 * integration's `emailVerification.sendVerificationEmail` and
 * `emailAndPassword.sendResetPassword` positions.
 */
export function createAuthEmailCallbacks(
  transport: UziEmailTransport,
  options: CreateAuthEmailSendersOptions,
): {
  sendVerificationEmail: UziAuthEmailSender;
  sendResetPassword: UziAuthEmailSender;
} {
  return {
    sendVerificationEmail: createVerificationEmailSender(transport, options),
    sendResetPassword: createPasswordResetEmailSender(transport, options),
  };
}