import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { registrations } from "@/db/schema";
import { audit } from "@/lib/audit";
import { parseCalendlyEvent, verifyCalendlySignature } from "@/lib/calendly";
import { getTenant } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { log } from "@/lib/log";

/**
 * Calendly webhook (invitee.created / invitee.canceled), see lib/calendly.ts.
 * Subscription: POST https://api.calendly.com/webhook_subscriptions with url {APP_URL}/api/calendly/webhook,
 * events ["invitee.created","invitee.canceled"], scope "organization" (needs Calendly Standard plan or higher).
 * The signing key goes into the CALENDLY_WEBHOOK_SIGNING_KEY secret. scripts/calendly-webhook.ts does both.
 */
export async function POST(req: Request) {
  const key = getEnv().CALENDLY_WEBHOOK_SIGNING_KEY;
  if (!key) return new Response("Not configured", { status: 404 });
  const raw = await req.text();
  if (!(await verifyCalendlySignature(raw, req.headers.get("calendly-webhook-signature"), key))) {
    return new Response("Forbidden", { status: 403 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const ev = parseCalendlyEvent(body);
  if (!ev) return Response.json({ ok: true, ignored: true });

  const db = getDb();
  const tenant = await getTenant();
  // Exact match via our utm_content; otherwise the most recent registration with that address.
  let reg = ev.registrationId
    ? (await db.select({ id: registrations.id }).from(registrations).where(and(eq(registrations.tenantId, tenant.id), eq(registrations.id, ev.registrationId))).limit(1))[0]
    : undefined;
  const matchedBy = reg ? "link" : "email";
  if (!reg && ev.email) {
    reg = (
      await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(and(eq(registrations.tenantId, tenant.id), eq(registrations.emailNormalized, ev.email)))
        .orderBy(desc(registrations.createdAt))
        .limit(1)
    )[0];
  }
  if (!reg) {
    log.info("calendly webhook: no matching registration", { kind: ev.kind });
    return Response.json({ ok: true, matched: false });
  }

  const now = new Date();
  if (ev.kind === "booked") {
    await db.update(registrations).set({ appointmentBookedAt: now, appointmentStartsAt: ev.startsAt, appointmentCancelledAt: null }).where(eq(registrations.id, reg.id));
  } else if (!ev.rescheduled) {
    await db.update(registrations).set({ appointmentCancelledAt: now }).where(eq(registrations.id, reg.id));
  }
  await audit({
    actor: { type: "webhook", tenantId: tenant.id },
    action: ev.kind === "booked" ? "booking.created" : ev.rescheduled ? "booking.rescheduled" : "booking.canceled",
    entityType: "registration",
    entityId: reg.id,
    details: { provider: "calendly", matchedBy, startsAt: ev.startsAt?.toISOString() ?? null },
  });
  return Response.json({ ok: true, matched: true });
}
