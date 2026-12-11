/**
 * Test-only fixture Worker: the native Workers surface an application would
 * deploy for transactional email. The application owns the Wrangler
 * `send_email` binding (bound here as `EMAIL`), the sender, the branding and
 * every URL; this fixture only injects them into the shipped module.
 *
 * Typed failures map to stable JSON shapes so host-side tests can assert the
 * exact failure class instead of a transport error page. No real email is
 * ever sent: the binding is Miniflare's local simulation.
 */
import {
  createAuthEmailCallbacks,
  createEmailTransport,
  UziEmailConfigError,
  UziEmailDeliveryError,
} from "../../src/index.js";

export interface FixtureEnv {
  /** The native Email Sending binding value, when declared. */
  EMAIL?: unknown;
  /** The app-owned sender address for this fixture run. */
  SENDER?: string;
  /** The app-owned branding name. */
  APP_NAME?: string;
  /** Optional app-owned support link. */
  SUPPORT_URL?: string;
  /** Explicit loopback opt-in for development links. */
  ALLOW_LOOPBACK?: string;
}

function jsonFailure(error: unknown): Response {
  if (error instanceof UziEmailConfigError) {
    return Response.json(
      { delivered: false, error: error.name, message: error.message },
      { status: 503 },
    );
  }
  if (error instanceof UziEmailDeliveryError) {
    return Response.json(
      { delivered: false, error: error.name, message: error.message, code: error.code ?? null },
      { status: 502 },
    );
  }
  return new Response("unexpected fixture failure", { status: 500 });
}

export default {
  async fetch(request: Request, env: FixtureEnv): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
    try {
      const transport = createEmailTransport({
        binding: env.EMAIL,
        bindingName: "EMAIL",
        from: env.SENDER ?? "",
      });
      const branding = {
        appName: env.APP_NAME ?? "Fixture App",
        ...(env.SUPPORT_URL ? { supportUrl: env.SUPPORT_URL } : {}),
      };
      const body = (await request.json()) as Record<string, unknown>;
      if (url.pathname === "/send") {
        await transport.send({
          to: String(body.to ?? ""),
          subject: String(body.subject ?? ""),
          text: typeof body.text === "string" ? body.text : undefined,
          html: typeof body.html === "string" ? body.html : undefined,
        });
        return Response.json({ delivered: true });
      }
      if (url.pathname === "/verify") {
        const callbacks = createAuthEmailCallbacks(transport, {
          branding,
          allowInsecureLoopback: env.ALLOW_LOOPBACK === "true",
        });
        await callbacks.sendVerificationEmail({
          user: { email: String(body.to ?? "") },
          url: String(body.url ?? ""),
        });
        return Response.json({ delivered: true });
      }
      return new Response("not found", { status: 404 });
    } catch (error) {
      return jsonFailure(error);
    }
  },
};