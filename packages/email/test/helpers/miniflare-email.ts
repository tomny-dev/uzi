import { Miniflare, convertV4MiniflareOptions } from "miniflare";

export interface NativeEmailFixtureOptions {
  /** Bind the native `send_email` binding (default true). */
  withBinding?: boolean;
  /** The binding's allowed sender addresses. */
  allowedSenderAddresses?: string[];
  /** The binding's single allowed destination address. */
  destinationAddress?: string;
  /** Additional text bindings for the fixture worker (for example SENDER). */
  bindings?: Record<string, string>;
}

export interface NativeEmailFixture {
  mf: Miniflare;
  dispose(): Promise<void>;
}

/**
 * Start a real workerd runtime with the native Cloudflare Email Sending
 * (`send_email`) binding, exactly like an application would configure it in
 * its Worker config. The local binding simulates delivery inside workerd: it
 * enforces the binding's own sender/destination policy and never sends real
 * email.
 */
export async function createNativeEmailFixture(
  script: string,
  options: NativeEmailFixtureOptions = {},
): Promise<NativeEmailFixture> {
  const withBinding = options.withBinding ?? true;
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: script,
      // The Email Sending binding is an RPC surface; workers built with a
      // compatibility date before 2024-04-03 cannot call it (real apps
      // provisioned after that date already default to it).
      compatibilityDate: "2024-04-03",
      ...(options.bindings ? { bindings: options.bindings } : {}),
      ...(withBinding
        ? {
            email: {
              send_email: [
                {
                  name: "EMAIL_SENDING",
                  ...(options.allowedSenderAddresses
                    ? { allowed_sender_addresses: options.allowedSenderAddresses }
                    : {}),
                  ...(options.destinationAddress
                    ? { destination_address: options.destinationAddress }
                    : {}),
                },
              ],
            },
          }
        : {}),
    }),
  );
  await mf.ready;
  return {
    mf,
    dispose: () => mf.dispose(),
  };
}