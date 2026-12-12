import { getDb } from "@/db";
import { applyDeliveryEvent, parseEventTime, type DeliveryEvent } from "@/lib/delivery-events";
import { getEnv } from "@/lib/env";
import { log } from "@/lib/log";

type Smtp2goEvent = Record<string, unknown> & { event?: string; email_id?: string; bounce?: string; time?: unknown; sendtime?: unknown };

/**
 * SMTP2GO webhook (Settings > Webhooks in app-eu.smtp2go.com). URL:
 *   {APP_URL}/api/smtp2go/webhook?secret={SMTP2GO_WEBHOOK_SECRET}
 * Events: delivered, bounce, spam, reject (open/click only if tracking is switched on).
 * SMTP2GO does not sign payloads, so the secret in the URL is the only check. Body is JSON or
 * form-encoded (whichever is chosen in the webhook settings). Messages are matched by email_id,
 * which the send API returned and we stored in email_messages.provider_message_id.
 */
export async function POST(req: Request) {
  const secret = getEnv().SMTP2GO_WEBHOOK_SECRET;
  if (!secret || new URL(req.url).searchParams.get("secret") !== secret) {
    return new Response("Forbidden", { status: 403 });
  }
  const events = await readEvents(req);
  const db = getDb();
  let applied = 0;
  for (const e of events) {
    const id = typeof e.email_id === "string" ? e.email_id : undefined;
    const mapped = mapEvent(e);
    if (!id || !mapped) continue;
    await applyDeliveryEvent(db, id, mapped);
    applied++;
  }
  if (events.length && !applied) log.info("smtp2go webhook: nothing applied", { events: events.map((e) => e.event) });
  return Response.json({ ok: true, applied });
}

function mapEvent(e: Smtp2goEvent): DeliveryEvent | null {
  const at = parseEventTime(e.time ?? e.sendtime);
  switch (e.event) {
    case "delivered":
      return { kind: "delivered", at };
    case "open":
      return { kind: "opened", at };
    case "click":
      return { kind: "clicked", at };
    case "bounce":
      return { kind: "problem", status: e.bounce === "soft" ? "soft_bounce" : "hard_bounce", at };
    case "spam":
      return { kind: "problem", status: "spam", at };
    case "reject":
      return { kind: "problem", status: "blocked", at };
    default:
      return null; // processed, unsubscribe, resubscribe, sms_*
  }
}

async function readEvents(req: Request): Promise<Smtp2goEvent[]> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    return form ? [Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]))] : [];
  }
  const body = (await req.json().catch(() => null)) as Smtp2goEvent | Smtp2goEvent[] | null;
  return Array.isArray(body) ? body : body && typeof body === "object" ? [body] : [];
}
