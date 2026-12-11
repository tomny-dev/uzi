/**
 * Test-only fixture Worker: the native Workers runtime surface an
 * application would deploy for transactional account email. The fixture
 * builds a Uzi email sender from the Worker environment on each request —
 * the native Cloudflare Email Sending binding (`EMAIL`), the app-owned
 * sender address (`FROM`), the trusted app origin (`BASE_URL`) and JSON
 * branding (`BRAND`) — so every test dispatch exercises the shipped module
 * inside real workerd with nothing about delivery owned by the test harness
 * beyond the binding configuration itself.
 */
import {
  createUziEmailSender,
  requireSendEmailBinding,
  renderVerificationEmail,
  type UziEmailBranding,
  type UziSendEmailBinding,
} from "../../src/index.js";

export interface FixtureEnv {
  /** The native Email Sending binding, absent when misconfigured. */
  EMAIL?: UziSendEmailBinding;
  /** App-owned sender address; invalid values fail closed. */
  FROM?: string;
  /** Trusted app origin for the verification link. */
  BASE_URL?: string;
  /** JSON branding for the template. */
  BRAND?: string;
}

function typedFailure(error: unknown): Response {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return Response.json(
    {
      ok: false,
      error: {
        name: error instanceof Error ? error.name : "UnknownError",
        ...(typeof code === "string" && code !== "" ? { code } : {}),
      },
    },
    { status: error instanceof Error && error.name === "UziEmailDeliveryError" ? 502 : 500 },
  );
}

export default {
  async fetch(request: Request, env: FixtureEnv): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/send") {
      return new Response("not found", { status: 404 });
    }
    try {
      const binding = requireSendEmailBinding(env, "EMAIL");
      const sender = createUziEmailSender({
        binding,
        from: env.FROM ?? "",
      });
      const branding: UziEmailBranding = JSON.parse(env.BRAND ?? "{}");
      const baseUrl = env.BASE_URL ?? "https://app.example.com";
      const content = renderVerificationEmail({
        url: `${baseUrl}/verify-email?token=fixture-token`,
        branding,
        trustedOrigins: [baseUrl],
      });
      const body = (await request.json().catch(() => null)) as { to?: string } | null;
      const result = await sender.send({
        to: body?.to ?? "",
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      return Response.json({ ok: true, messageId: result.messageId });
    } catch (error) {
      return typedFailure(error);
    }
  },
};