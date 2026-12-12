import { getDb } from "@/db";
import { applyDeliveryEvent, parseEventTime, type DeliveryEvent } from "@/lib/delivery-events";
import { getEnv } from "@/lib/env";

type BrevoEvent = { event?: string; "message-id"?: string; date?: string; ts_event?: number };

/**
 * Brevo transactional webhook. Configure in Brevo with URL
 *   {APP_URL}/api/brevo/webhook?secret={BREVO_WEBHOOK_SECRET}
 * Still needed while Brevo is the fallback provider.
 */
export async function POST(req: Request) {
  const secret = getEnv().BREVO_WEBHOOK_SECRET;
  if (!secret || new URL(req.url).searchParams.get("secret") !== secret) {
    return new Response("Forbidden", { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as BrevoEvent | BrevoEvent[] | null;
  const events = Array.isArray(body) ? body : body ? [body] : [];
  const db = getDb();
  for (const e of events) {
    const id = e["message-id"];
    const mapped = id ? mapEvent(e) : null;
    if (id && mapped) await applyDeliveryEvent(db, id, mapped);
  }
  return Response.json({ ok: true });
}

function mapEvent(e: BrevoEvent): DeliveryEvent | null {
  const at = e.ts_event ? parseEventTime(e.ts_event) : new Date();
  switch (e.event) {
    case "delivered":
      return { kind: "delivered", at };
    case "opened":
    case "unique_opened":
    case "proxy_open":
      return { kind: "opened", at };
    case "click":
      return { kind: "clicked", at };
    case "hard_bounce":
    case "soft_bounce":
    case "blocked":
    case "invalid_email":
    case "spam":
    case "error":
      return { kind: "problem", status: e.event, at };
    default:
      return null;
  }
}
