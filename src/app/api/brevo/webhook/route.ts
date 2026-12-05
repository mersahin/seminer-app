import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { emailMessages } from "@/db/schema";
import { getEnv } from "@/lib/env";

type BrevoEvent = { event?: string; "message-id"?: string; date?: string; ts_event?: number };

/**
 * Brevo transactional webhook. Configure in Brevo with URL
 *   {APP_URL}/api/brevo/webhook?secret={BREVO_WEBHOOK_SECRET}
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
    if (!id) continue;
    const at = e.ts_event ? new Date(e.ts_event * 1000) : new Date();
    const patch: Partial<typeof emailMessages.$inferInsert> = {};
    switch (e.event) {
      case "delivered":
        patch.deliveredAt = at;
        patch.status = "delivered";
        break;
      case "opened":
      case "unique_opened":
      case "proxy_open":
        patch.openedAt = at;
        patch.status = "opened";
        break;
      case "click":
        patch.clickedAt = at;
        patch.status = "clicked";
        break;
      case "hard_bounce":
      case "soft_bounce":
      case "blocked":
      case "invalid_email":
      case "spam":
      case "error":
        patch.status = e.event;
        break;
      default:
        continue;
    }
    await db.update(emailMessages).set(patch).where(eq(emailMessages.providerMessageId, id));
  }
  return Response.json({ ok: true });
}
