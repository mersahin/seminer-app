import { and, eq, gt, lt, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { sendRegistrationEmail, type EmailKind } from "@/lib/email";
import { REMINDERS, reminderDue } from "@/lib/reminders";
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
  const result: Record<string, number> = {};
  const nowD = new Date(now);
  // Reminder sequence (5d, 3d, 1d, 1h): due window per rule, see lib/reminders.ts.
  for (const rule of REMINDERS) {
    const rows = await db
      .select({ r: registrations, s: seminars })
      .from(registrations)
      .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
      .where(
        and(
          eq(seminars.tenantId, tenant.id),
          eq(seminars.status, "published"),
          // due: start - before <= now < start - before + grace
          lte(seminars.startsAt, new Date(now + rule.beforeMin * MIN)),
          gt(seminars.startsAt, new Date(now + (rule.beforeMin - rule.graceMin) * MIN)),
          sql`${registrations.createdAt} <= ${seminars.startsAt} - make_interval(mins => ${rule.beforeMin + rule.minLeadMin})`,
          sql`not exists (select 1 from email_messages m where m.registration_id = ${registrations.id} and m.kind = ${rule.kind})`,
        ),
      )
      .limit(300);
    let sent = 0;
    for (const { r, s } of rows) {
      if (!reminderDue(rule, s.startsAt, r.createdAt, nowD)) continue;
      const res = await sendRegistrationEmail(db, { tenant, seminar: s, registration: r, kind: rule.kind });
      if (res.ok) sent++;
    }
    result[rule.kind] = sent;
  }
  // "starting now": once the meeting link opens (start - meetingOpensBeforeMin) until 20 min after start
  {
    const kind: EmailKind = "starting_now";
    const rows = await db
      .select({ r: registrations, s: seminars })
      .from(registrations)
      .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
      .where(
        and(
          eq(seminars.tenantId, tenant.id),
          eq(seminars.status, "published"),
          gt(seminars.startsAt, new Date(now - 20 * MIN)),
          lt(seminars.startsAt, new Date(now + 30 * MIN)),
          lt(registrations.createdAt, new Date(now - 10 * MIN)),
          sql`${seminars.startsAt} - make_interval(mins => ${seminars.meetingOpensBeforeMin}) <= now()`,
          sql`not exists (select 1 from email_messages m where m.registration_id = ${registrations.id} and m.kind = ${kind})`,
        ),
      )
      .limit(300);
    let sent = 0;
    for (const { r, s } of rows) {
      const res = await sendRegistrationEmail(db, { tenant, seminar: s, registration: r, kind });
      if (res.ok) sent++;
    }
    result[kind] = sent;
  }
  // Attendance follow-ups: "attended" = a meeting click by this registrant (personal link, or own link while registered).
  const notJoined = sql`not exists (select 1 from link_clicks l where l.registration_id = ${registrations.id} and l.action = 'meeting')`;
  const followUps: { kind: EmailKind; due: ReturnType<typeof sql> }[] = [
    {
      // "We're waiting for you": X min after start, while the meeting is still open (max 30 min late).
      kind: "reminder_waiting",
      due: sql`${seminars.waitingEmailAfterMin} is not null
        and now() >= ${seminars.startsAt} + make_interval(mins => ${seminars.waitingEmailAfterMin})
        and now() < ${seminars.startsAt} + make_interval(mins => least(${seminars.waitingEmailAfterMin} + 30, ${seminars.bookingSwitchAfterMin}))
        and ${registrations.createdAt} < ${seminars.startsAt} + make_interval(mins => ${seminars.waitingEmailAfterMin})`,
    },
    {
      // "We missed you": after the seminar ends (up to 24 h later), with the booking link via the personal link.
      kind: "reminder_missed",
      due: sql`${seminars.missedEmailEnabled}
        and now() >= ${seminars.startsAt} + make_interval(mins => greatest(${seminars.durationMinutes}, ${seminars.bookingSwitchAfterMin}))
        and now() < ${seminars.startsAt} + make_interval(mins => greatest(${seminars.durationMinutes}, ${seminars.bookingSwitchAfterMin})) + interval '24 hours'`,
    },
  ];
  for (const f of followUps) {
    const rows = await db
      .select({ r: registrations, s: seminars })
      .from(registrations)
      .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
      .where(
        and(
          eq(seminars.tenantId, tenant.id),
          eq(seminars.status, "published"),
          lte(seminars.startsAt, new Date(now)),
          gt(seminars.startsAt, new Date(now - 2 * 24 * 60 * MIN)),
          f.due,
          notJoined,
          sql`not exists (select 1 from email_messages m where m.registration_id = ${registrations.id} and m.kind = ${f.kind})`,
        ),
      )
      .limit(300);
    let sent = 0;
    for (const { r, s } of rows) {
      const res = await sendRegistrationEmail(db, { tenant, seminar: s, registration: r, kind: f.kind });
      if (res.ok) sent++;
    }
    result[f.kind] = sent;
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
