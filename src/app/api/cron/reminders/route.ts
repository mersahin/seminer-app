import { and, eq, gt, isNull, lt, lte, sql } from "drizzle-orm";
import { purgeOrphanFollowups } from "@/lib/lead-followup";
import { getDb } from "@/db";
import { registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { sendRegistrationEmail, type EmailKind } from "@/lib/email";
import { effectiveSteps, MAX_BEFORE_MIN, reminderDue, toRule } from "@/lib/reminders";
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
  // Reminder sequence: each seminar's own schedule, else the tenant default (lib/reminders.ts).
  // Upcoming published seminars are few; per due step one query for its recipients (sequential, never parallel).
  const upcoming = await db
    .select()
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenant.id), eq(seminars.status, "published"), gt(seminars.startsAt, nowD), lte(seminars.startsAt, new Date(now + MAX_BEFORE_MIN * MIN))));
  for (const s of upcoming) {
    for (const rule of effectiveSteps(tenant.reminderSteps, s.reminderSteps).map(toRule)) {
      const dueAt = s.startsAt.getTime() - rule.beforeMin * MIN;
      if (now < dueAt || now >= dueAt + rule.graceMin * MIN) continue;
      const kind = rule.kind as EmailKind;
      const rows = await db
        .select()
        .from(registrations)
        .where(
          and(
            eq(registrations.seminarId, s.id),
            lte(registrations.createdAt, new Date(dueAt - rule.minLeadMin * MIN)),
            isNull(registrations.cancelledAt),
            sql`not exists (select 1 from email_messages m where m.registration_id = ${registrations.id} and m.kind = ${kind})`,
          ),
        )
        .limit(300);
      let sent = 0;
      for (const r of rows) {
        if (!reminderDue(rule, s.startsAt, r.createdAt, nowD)) continue;
        const res = await sendRegistrationEmail(db, { tenant, seminar: s, registration: r, kind });
        if (res.ok) sent++;
      }
      result[kind] = (result[kind] ?? 0) + sent;
    }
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
          isNull(registrations.cancelledAt),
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
  const endAt = sql`${seminars.startsAt} + make_interval(mins => greatest(${seminars.durationMinutes}, ${seminars.bookingSwitchAfterMin}))`;
  // Next day at HH:MM in the seminar's time zone (DST-safe: local date + 1, local time, back to UTC).
  const nextDayAt = sql`((((${seminars.startsAt} at time zone ${seminars.timezone})::date + 1) + (${seminars.missedEmailNextDayAt})::time) at time zone ${seminars.timezone})`;
  const missedDueAt = sql`(case when ${seminars.missedEmailNextDayAt} is null then ${endAt} else greatest(${endAt}, ${nextDayAt}) end)`;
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
      // "We missed you": after the seminar ends, or the next day at a set local time (up to 24 h later),
      // with the booking link via the personal link.
      kind: "reminder_missed",
      due: sql`${seminars.missedEmailEnabled}
        and now() >= ${missedDueAt}
        and now() < ${missedDueAt} + interval '24 hours'`,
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
          isNull(registrations.cancelledAt),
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
  // audit log after 12 months (security logs, Art. 32), info@ inbox copies 12 months after the last
  // message of their conversation (the forwarded original stays in the team mailbox), digests/heartbeats are tiny ops rows.
  const purged = await db.execute(sql`
    with old_regs as (
      delete from registrations r using seminars s
      where r.seminar_id = s.id and s.starts_at < now() - interval '12 months'
      returning r.id
    ), old_clicks as (
      delete from link_clicks where created_at < now() - interval '90 days' returning id
    ), old_audit as (
      delete from audit_log where created_at < now() - interval '12 months' returning id
    ), old_inbox as (
      delete from inbox_messages where thread_id in (
        select thread_id from inbox_messages group by thread_id having max(created_at) < now() - interval '12 months'
      ) returning id
    )
    select (select count(*)::int from old_regs) regs, (select count(*)::int from old_clicks) clicks, (select count(*)::int from old_audit) audit,
           (select count(*)::int from old_inbox) inbox
  `);
  const leadPurged = await purgeOrphanFollowups(db);
  const summary = { ...result, purged: { ...purged[0], ...leadPurged } };
  await setState(db, "cron.reminders", summary);
  const p = purged[0] as { regs: number; clicks: number; audit: number; inbox: number };
  if (Object.values(result).some((n) => n > 0) || p.regs || p.clicks || p.audit || p.inbox) {
    await audit({ actor: { type: "system", tenantId: tenant.id }, action: "cron.reminders", details: summary });
  }
  log.info("cron reminders done", summary);
  return Response.json({ ok: true, ...summary });
}
