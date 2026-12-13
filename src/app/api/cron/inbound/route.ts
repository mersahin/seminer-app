import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { applyCalendarReply } from "@/lib/calendar-reply";
import { isCronRequest } from "@/lib/cron-auth";
import { forwardTargets, parseInbound, setForwardResult, storeInbound } from "@/lib/inbox";
import { log } from "@/lib/log";
import { maskEmail } from "@/lib/privacy";

/**
 * Incoming mail for the admin inbox. Only the Worker's own email handler calls this (Bearer CRON_SECRET):
 * POST = raw RFC 5322 message (envelope in x-envelope-from / x-envelope-to). Stores it and answers where
 * the Worker must forward it. PUT = forwarding result for a stored message.
 */
export async function POST(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const raw = await req.arrayBuffer();
  const tenant = await getTenant();
  const parsed = await parseInbound(raw, { from: req.headers.get("x-envelope-from"), to: req.headers.get("x-envelope-to") });
  const db = getDb();
  const r = await storeInbound(db, tenant.id, parsed);
  // "Abgesagt"/"Declined" answer to the calendar invite: mark the registration cancelled (reversible).
  if (parsed.calendar && !r.duplicate) {
    try {
      const c = await applyCalendarReply(db, tenant.id, parsed.replyTo || parsed.fromEmail, parsed.calendar);
      if (!c && parsed.replyTo) await applyCalendarReply(db, tenant.id, parsed.fromEmail, parsed.calendar);
      log.info("calendar reply", { id: r.id, answer: parsed.calendar.answer, registration: c?.registrationId ?? null, changed: c?.changed ?? false });
    } catch (e) {
      log.error("calendar reply not applied", { id: r.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  log.info("inbound email stored", { id: r.id, thread: r.threadId, duplicate: r.duplicate, from: maskEmail(parsed.fromEmail), bytes: raw.byteLength });
  return Response.json({ ...r, forwardTo: forwardTargets(tenant) });
}

export async function PUT(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const body = (await req.json()) as { id: string; forwardedTo: string[]; error?: string | null };
  const tenant = await getTenant();
  await setForwardResult(getDb(), tenant.id, body.id, body);
  if (body.error) log.error("inbound forward failed", { id: body.id, error: body.error });
  return Response.json({ ok: true });
}
