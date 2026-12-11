import { MissingEmailBindingError } from "./errors.js";

/**
 * One transactional message in the structural subset of the Cloudflare Email
 * Sending binding's message-builder shape. One recipient per message: this is
 * transactional account mail, never bulk or broadcast delivery.
 */
export interface UziEmailMessage {
  /** The single verified recipient address. */
  readonly to: string;
  /** The application's verified sender address. */
  readonly from: string;
  readonly subject: string;
  /** Plain-text alternative; always rendered alongside the HTML part. */
  readonly text: string;
  /** Pre-escaped HTML part; render through the shared templates or escape
   * every interpolated value yourself. */
  readonly html: string;
  readonly replyTo?: string;
  /** Optional additional headers; values must not contain newlines. */
  readonly headers?: Readonly<Record<string, string>>;
}

/**
 * The injected typed transport: structurally the application's native
 * Cloudflare Email Sending (`send_email`) binding, whose `send` accepts one
 * message-builder object and resolves when the message was accepted. Uzi
 * ships no provider SDK and never constructs the binding itself; the
 * application owns the binding name, allowed senders/destinations and all
 * secrets. Any object with this shape (for example a test double) satisfies
 * the contract.
 */
export interface UziEmailTransport {
  send(message: UziEmailMessage): Promise<unknown>;
}

/**
 * Read the Email Sending binding from the current Worker environment, never
 * from globals. The binding is checked at runtime to give a useful
 * configuration error. This is not a substitute for the binding's own
 * sender/destination policy.
 */
export function requireEmailBinding<Env extends object>(
  env: Env,
  name: keyof Env & string,
): UziEmailTransport {
  const value: unknown = env[name];
  if (!value || typeof value !== "object" || typeof (value as { send?: unknown }).send !== "function") {
    throw new MissingEmailBindingError(name);
  }
  return value as UziEmailTransport;
}