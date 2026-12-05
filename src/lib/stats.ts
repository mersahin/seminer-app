import { sql } from "drizzle-orm";
import type { DB } from "@/db";

export type ConsultantStats = {
  consultantId: string | null;
  name: string | null;
  code: string | null;
  inPool: boolean | null;
  capacity: number | null;
  ownRegs: number;
  poolRegs: number;
  totalRegs: number;
  linkViews: number;
  meetingJoins: number;
  bookingClicks: number;
  emailsSent: number;
  emailsDelivered: number;
  emailsOpened: number;
};

const num = (v: unknown) => Number(v ?? 0);

export async function seminarConsultantStats(db: DB, seminarId: string): Promise<ConsultantStats[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`
    with people as (
      select c.id, c.name, c.code, sc.in_pool, sc.capacity
      from seminar_consultants sc join consultants c on c.id = sc.consultant_id
      where sc.seminar_id = ${seminarId}
      union
      select null, null, null, null, null
    ),
    regs as (
      select consultant_id,
        count(*) filter (where source = 'consultant_link') own,
        count(*) filter (where source = 'pool') pool,
        count(*) total
      from registrations where seminar_id = ${seminarId} group by consultant_id
    ),
    clicks as (
      select consultant_id,
        count(*) filter (where link_type = 'consultant' and action in ('form','quick_form')) views,
        count(*) filter (where action = 'meeting') meeting,
        count(*) filter (where action = 'booking') booking
      from link_clicks where seminar_id = ${seminarId} group by consultant_id
    ),
    mails as (
      select r.consultant_id,
        count(*) filter (where m.status not in ('queued','failed','skipped')) sent,
        count(*) filter (where m.delivered_at is not null) delivered,
        count(*) filter (where m.opened_at is not null) opened
      from email_messages m join registrations r on r.id = m.registration_id
      where r.seminar_id = ${seminarId} group by r.consultant_id
    )
    select p.id consultant_id, p.name, p.code, p.in_pool, p.capacity,
      coalesce(regs.own,0) own, coalesce(regs.pool,0) pool, coalesce(regs.total,0) total,
      coalesce(clicks.views,0) views, coalesce(clicks.meeting,0) meeting, coalesce(clicks.booking,0) booking,
      coalesce(mails.sent,0) sent, coalesce(mails.delivered,0) delivered, coalesce(mails.opened,0) opened
    from people p
    left join regs on regs.consultant_id is not distinct from p.id
    left join clicks on clicks.consultant_id is not distinct from p.id
    left join mails on mails.consultant_id is not distinct from p.id
    order by total desc, p.name nulls last
  `);
  return rows
    .map((r) => ({
      consultantId: (r.consultant_id as string) ?? null,
      name: (r.name as string) ?? null,
      code: (r.code as string) ?? null,
      inPool: (r.in_pool as boolean) ?? null,
      capacity: r.capacity == null ? null : num(r.capacity),
      ownRegs: num(r.own),
      poolRegs: num(r.pool),
      totalRegs: num(r.total),
      linkViews: num(r.views),
      meetingJoins: num(r.meeting),
      bookingClicks: num(r.booking),
      emailsSent: num(r.sent),
      emailsDelivered: num(r.delivered),
      emailsOpened: num(r.opened),
    }))
    .filter((r) => r.consultantId || r.totalRegs || r.linkViews || r.meetingJoins || r.bookingClicks);
}

export async function seminarSummary(db: DB, tenantId: string) {
  const rows = await db.execute<Record<string, unknown>>(sql`
    select s.id, s.title, s.slug, s.starts_at, s.status, s.timezone,
      (select count(*) from registrations r where r.seminar_id = s.id) regs,
      (select count(*) from registrations r where r.seminar_id = s.id and r.source = 'pool') pool,
      (select count(*) from link_clicks l where l.seminar_id = s.id) clicks,
      (select count(*) from link_clicks l where l.seminar_id = s.id and l.action = 'meeting') joins
    from seminars s where s.tenant_id = ${tenantId}
    order by s.starts_at desc
  `);
  return rows.map((r) => ({
    id: r.id as string,
    title: r.title as string,
    slug: r.slug as string,
    startsAt: new Date(r.starts_at as string),
    status: r.status as string,
    timezone: r.timezone as string,
    regs: num(r.regs),
    pool: num(r.pool),
    clicks: num(r.clicks),
    joins: num(r.joins),
  }));
}
