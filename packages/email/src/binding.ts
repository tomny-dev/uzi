/**
 * The message shape handed to the native binding's `send` method. Declared
 * structurally so applications need no provider SDK or types package for the
 * trivial binding call; it matches the native Cloudflare Email Sending
 * binding surface used here (outbound Email Sending only, never inbound
 * email routing).
 */
export interface SendEmailBindingMessage {
  to: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
  replyTo?: string;
}

/** The native binding's delivery acknowledgement shape. */
export interface SendEmailResult {
  messageId: string;
}

/**
 * Structural surface of the native Cloudflare Email Sending binding: the
 * `send()` method of the `send_email` binding the application declares in
 * its own Wrangler configuration and injects here. Uzi owns no binding,
 * sender, or platform account.
 */
export interface SendEmailBinding {
  send(message: SendEmailBindingMessage): Promise<SendEmailResult>;
}

/** Structural check for the native Email Sending binding surface. */
export function isSendEmailBinding(value: unknown): value is SendEmailBinding {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as SendEmailBinding).send === "function"
  );
}