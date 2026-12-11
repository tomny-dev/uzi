import type { UziEmailSender } from "./sender.js";

/**
 * The structural user shape Better Auth passes to its email callbacks. Kept
 * structural so this module ships no runtime dependency on Better Auth.
 */
export interface UziEmailCallbackUser {
  email: string;
  name?: string | null;
}

/** The context Better Auth hands to `sendVerificationEmail` and
 * `sendResetPassword` callbacks. The library embeds its single-use token in
 * `url`; this module never reads, stores or logs the token separately. */
export interface UziEmailCallbackContext {
  user: UziEmailCallbackUser;
  url: string;
  token?: string;
}

/**
 * A Better Auth-compatible email callback. The helpers below return exactly
 * this shape so applications can pass them straight into `createAuth`'s
 * `emailVerification.sendVerificationEmail` and `emailAndPassword.sendResetPassword`.
 */
export type UziEmailCallback = (context: UziEmailCallbackContext) => Promise<void>;

/**
 * Build a Better Auth verification-email callback from a sender. Library
 * semantics are preserved: the callback resolves only after the transport
 * accepted the message, rejects with the sender's typed errors when it did
 * not (Better Auth handles that rejection itself), sends exactly once and
 * never retries. Delivery failure is never reported as success.
 */
export function createVerificationEmailCallback(sender: UziEmailSender): UziEmailCallback {
  return async ({ user, url }: UziEmailCallbackContext): Promise<void> => {
    await sender.sendVerificationEmail({ to: user.email, url, name: user.name ?? null });
  };
}

/**
 * Build a Better Auth password-reset callback from a sender, with the same
 * single-attempt, typed-failure semantics as the verification callback.
 */
export function createPasswordResetEmailCallback(sender: UziEmailSender): UziEmailCallback {
  return async ({ user, url }: UziEmailCallbackContext): Promise<void> => {
    await sender.sendPasswordResetEmail({ to: user.email, url, name: user.name ?? null });
  };
}