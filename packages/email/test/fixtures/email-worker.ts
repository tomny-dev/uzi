/**
 * Test-only fixture Worker: the native Workers email surface an application
 * would deploy. The sender is built per request from the Worker environment;
 * production applications create their singleton once per isolate.
 *
 * The Email Sending binding, sender address and branding come from Worker
 * bindings — nothing about delivery is owned by Uzi. Composed messages are
 * recorded in this fixture's memory so host-side tests can assert on what
 * the binding actually received; that capture is test-only, never library
 * behavior.
 */
import {
  createPasswordResetEmailCallback,
  createUziEmailSender,
  createVerificationEmailCallback,
  requireEmailBinding,
  UziEmailSendError,
  type UziEmailMessage,
  type UziEmailTransport,
} from "../../src/index.js";

export interface FixtureEnv {
  EMAIL_SENDING?: UziEmailTransport;
  SENDER?: string;
}

interface SendRecord {
  kind: "verification" | "reset";
  ok: boolean;
  errorName?: string;
  failureReason?: string;
  transportCalls: number;
  message?: {
    to: string;
    from: string;
    subject: string;
    text: string;
    html: string;
  };
}

const records: SendRecord[] = [];

async function runAction(
  env: FixtureEnv,
  kind: "verification" | "reset",
  body: { to: string; url: string; name?: string },
): Promise<void> {
  const record: SendRecord = { kind, ok: false, transportCalls: 0 };
  records.push(record);
  let lastMessage: UziEmailMessage | undefined;
  try {
    const binding = requireEmailBinding(env, "EMAIL_SENDING");
    const transport: UziEmailTransport = {
      async send(message: UziEmailMessage): Promise<unknown> {
        record.transportCalls += 1;
        lastMessage = message;
        return binding.send(message);
      },
    };
    const sender = createUziEmailSender({
      transport,
      from: env.SENDER ?? "sender@example.com",
      bindingName: "EMAIL_SENDING",
      branding: { appName: "Fixture App", supportEmail: "support@example.com" },
    });
    const callback =
      kind === "verification"
        ? createVerificationEmailCallback(sender)
        : createPasswordResetEmailCallback(sender);
    await callback({ user: { email: body.to, name: body.name ?? null }, url: body.url });
    record.ok = true;
  } catch (error) {
    record.errorName = error instanceof Error ? error.name : "Unknown";
    if (error instanceof UziEmailSendError) {
      record.failureReason = error.reason;
    }
  }
  if (lastMessage) {
    record.message = {
      to: lastMessage.to,
      from: lastMessage.from,
      subject: lastMessage.subject,
      text: lastMessage.text,
      html: lastMessage.html,
    };
  }
}

export default {
  async fetch(request: Request, env: FixtureEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/fixture/records") {
      return Response.json({ records: records.splice(0, records.length) });
    }
    if (url.pathname === "/fixture/verification" || url.pathname === "/fixture/reset") {
      const body = (await request.json()) as { to: string; url: string; name?: string };
      await runAction(env, url.pathname === "/fixture/verification" ? "verification" : "reset", body);
      return Response.json({ ok: true });
    }
    return new Response("not found", { status: 404 });
  },
};