import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { sendRegistrationEmail, type EmailKind } from "@/lib/email";
import { audit } from "@/lib/audit";
import { isCronRequest } from "@/lib/cron-auth";
import { log } from "@/lib/log";
import { setState } from "@/lib/ops";

const MIN = 60_000;

/** Called every 15 minutes by the Worker cron trigger (see worker.ts). */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const db = getDb();
  const tenant = await getTenant();
  const now = Date.now();
  const windows: { kind: EmailKind; from: number; to: number; minAgeMin: number }[] = [
    { kind: "reminder_24h", from: now + 23 * 60 * MIN, to: now + 25 * 60 * MIN, minAgeMin: 120 },
    { kind: "reminder_1h", from: now + 30 * MIN, to: now + 75 * MIN, minAgeMin: 120 },
    // "starting now": once the meeting link opens (start - meetingOpensBeforeMin) until 20 min after start
    { kind: "starting_now", from: now - 20 * MIN, to: now + 30 * MIN, minAgeMin: 10 },
  ];
  const result: Record<string, number> = {};
  for (const w of windows) {
    const rows = await db
      .select({ r: registrations, s: seminars })
      .from(registrations)
      .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
      .where(
        and(
          eq(seminars.tenantId, tenant.id),
          eq(seminars.status, "published"),
          gt(seminars.startsAt, new Date(w.from)),
          lt(seminars.startsAt, new Date(w.to)),
          // registered well before, otherwise the confirmation is enough
          lt(registrations.createdAt, new Date(now - w.minAgeMin * MIN)),
          w.kind === "starting_now"
            ? sql`${seminars.startsAt} - make_interval(mins => ${seminars.meetingOpensBeforeMin}) <= now()`
            : sql`true`,
          sql`not exists (select 1 from email_messages m where m.registration_id = ${registrations.id} and m.kind = ${w.kind})`,
        ),
      )
      .limit(300);
    let sent = 0;
    for (const { r, s } of rows) {
      const res = await sendRegistrationEmail(db, { tenant, seminar: s, registration: r, kind: w.kind });
      if (res.ok) sent++;
    }
    result[w.kind] = sent;
  }
  // DSGVO retention: registrations 12 months after their seminar, link clicks after 90 days,
  // audit log after 12 months (security logs, Art. 32), digests/heartbeats are tiny ops rows.
  const purged = await db.execute(sql`
    with old_regs as (
      delete from registrations r using seminars s
      where r.seminar_id = s.id and s.starts_at < now() - interval '12 months'
      returning r.id
    ), old_clicks as (
      delete from link_clicks where created_at < now() - interval '90 days' returning id
    ), old_audit as (
      delete from audit_log where created_at < now() - interval '12 months' returning id
    )
    select (select count(*)::int from old_regs) regs, (select count(*)::int from old_clicks) clicks, (select count(*)::int from old_audit) audit
  `);
  const summary = { ...result, purged: purged[0] };
  await setState(db, "cron.reminders", summary);
  const p = purged[0] as { regs: number; clicks: number; audit: number };
  if (Object.values(result).some((n) => n > 0) || p.regs || p.clicks || p.audit) {
    await audit({ actor: { type: "system", tenantId: tenant.id }, action: "cron.reminders", details: summary });
  }
  log.info("cron reminders done", summary);
  return Response.json({ ok: true, ...summary });
}
