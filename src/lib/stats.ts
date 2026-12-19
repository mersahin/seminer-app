import { sql } from "drizzle-orm";
import type { DB } from "@/db";

export type ConsultantStats = {
  consultantId: string | null;
  name: string | null;
  deleted: boolean;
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
      select c.id, c.name, c.code, sc.in_pool, sc.capacity, c.deleted_at is not null deleted
      from seminar_consultants sc join consultants c on c.id = sc.consultant_id
      where sc.seminar_id = ${seminarId}
      union
      select null, null, null, null, null, false
    ),
    regs as (
      select consultant_id,
        count(*) filter (where source = 'consultant_link') own,
        count(*) filter (where source = 'pool') pool,
        count(*) total
      from registrations where seminar_id = ${seminarId} and cancelled_at is null group by consultant_id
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
        count(*) filter (where m.status not in ('queued','failed','skipped','unsubscribed')) sent,
        count(*) filter (where m.delivered_at is not null) delivered,
        count(*) filter (where m.opened_at is not null) opened
      from email_messages m join registrations r on r.id = m.registration_id
      where r.seminar_id = ${seminarId} and m.kind <> 'consultant_notice' group by r.consultant_id
    )
    select p.id consultant_id, p.name, p.code, p.in_pool, p.capacity, p.deleted,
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
      name: r.name == null ? null : `${r.name as string}${r.deleted ? " (silindi)" : ""}`,
      deleted: Boolean(r.deleted),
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
    // Deleted consultants only show up where they still have numbers.
    .filter((r) => (r.consultantId && !r.deleted) || r.totalRegs || r.linkViews || r.meetingJoins || r.bookingClicks);
}

export async function seminarSummary(db: DB, tenantId: string) {
  const rows = await db.execute<Record<string, unknown>>(sql`
    select s.id, s.title, s.slug, s.starts_at, s.status, s.timezone,
      (select count(*) from registrations r where r.seminar_id = s.id and r.cancelled_at is null) regs,
      (select count(*) from registrations r where r.seminar_id = s.id and r.cancelled_at is not null) cancelled,
      (select count(*) from registrations r where r.seminar_id = s.id and r.source = 'pool' and r.cancelled_at is null) pool,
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
    cancelled: num(r.cancelled),
    pool: num(r.pool),
    clicks: num(r.clicks),
    joins: num(r.joins),
  }));
}

export type DailyPoint = { day: string; own: number; pool: number };

/** Registrations per calendar day in `timeZone`, zero-filled between first and last day. */
function fillDays(rows: Record<string, unknown>[], from: string | null, to: string): DailyPoint[] {
  const map = new Map(rows.map((r) => [String(r.d).slice(0, 10), { own: num(r.own), pool: num(r.pool) }]));
  const start = from ?? to;
  const out: DailyPoint[] = [];
  const cur = new Date(`${start}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cur <= end && out.length < 400) {
    const key = cur.toISOString().slice(0, 10);
    out.push({ day: key, ...(map.get(key) ?? { own: 0, pool: 0 }) });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function seminarDaily(db: DB, seminarId: string, timeZone: string, startsAt: Date): Promise<DailyPoint[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`
    select (created_at at time zone ${timeZone})::date::text d,
      count(*) filter (where source <> 'pool') own,
      count(*) filter (where source = 'pool') pool
    from registrations where seminar_id = ${seminarId} and cancelled_at is null group by 1 order by 1
  `);
  if (rows.length === 0) return [];
  const seminarDay = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(startsAt);
  const today = todayIn(timeZone);
  const last = String(rows[rows.length - 1].d);
  const to = [last, today < seminarDay ? today : seminarDay].sort().at(-1)!;
  let days = fillDays(rows, String(rows[0].d), to);
  if (days.length > 60) days = days.slice(-60);
  return days;
}

export async function tenantDaily(db: DB, tenantId: string, timeZone: string, days = 30): Promise<DailyPoint[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`
    select (created_at at time zone ${timeZone})::date::text d,
      count(*) filter (where source <> 'pool') own,
      count(*) filter (where source = 'pool') pool
    from registrations
    where tenant_id = ${tenantId} and cancelled_at is null and created_at > now() - make_interval(days => ${days})
      and seminar_id not in (select id from seminars where status = 'deleted')
    group by 1 order by 1
  `);
  const today = todayIn(timeZone);
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  return fillDays(rows, from.toISOString().slice(0, 10), today);
}

export type Funnel = { views: number; regs: number; /** Cancelled registrations (not in regs). */ cancelled?: number; joined: number; booked: number; /** Appointments actually booked (Calendly webhook), not cancelled. */ appointments?: number; /** All link clicks (any action). */ clicks?: number };

export async function seminarFunnel(db: DB, seminarId: string): Promise<Funnel> {
  const [r] = await db.execute<Record<string, unknown>>(sql`
    select
      (select count(*) from link_clicks where seminar_id = ${seminarId} and action in ('form','quick_form')) views,
      (select count(*) from registrations where seminar_id = ${seminarId} and cancelled_at is null) regs,
      (select count(*) from registrations where seminar_id = ${seminarId} and cancelled_at is not null) cancelled,
      (select count(distinct coalesce(registration_id::text, id::text)) from link_clicks where seminar_id = ${seminarId} and action = 'meeting') joined,
      (select count(distinct coalesce(registration_id::text, id::text)) from link_clicks where seminar_id = ${seminarId} and action = 'booking') booked,
      (select count(*) from registrations where seminar_id = ${seminarId} and cancelled_at is null and appointment_booked_at is not null and appointment_cancelled_at is null) appointments,
      (select count(*) from link_clicks where seminar_id = ${seminarId}) clicks
  `);
  return { views: num(r?.views), regs: num(r?.regs), cancelled: num(r?.cancelled), joined: num(r?.joined), booked: num(r?.booked), appointments: num(r?.appointments), clicks: num(r?.clicks) };
}

export type ConsultantDayPoint = { day: string; clicks: number; regs: number };

/**
 * Per consultant and calendar day (in `timeZone`): visits of the registration page through the
 * consultant's own link (form opens) and registrations through that link. One query, zero-filled
 * on a shared day axis (at most the last 60 days, up to the seminar day).
 */
export async function seminarConsultantDaily(
  db: DB,
  seminarId: string,
  timeZone: string,
  startsAt: Date,
): Promise<{ days: string[]; series: Record<string, ConsultantDayPoint[]> }> {
  const rows = await db.execute<Record<string, unknown>>(sql`
    with c as (
      select consultant_id, (created_at at time zone ${timeZone})::date d, count(*) n
      from link_clicks
      where seminar_id = ${seminarId} and consultant_id is not null and link_type = 'consultant' and action in ('form','quick_form')
      group by 1, 2
    ),
    r as (
      select consultant_id, (created_at at time zone ${timeZone})::date d, count(*) n
      from registrations
      where seminar_id = ${seminarId} and consultant_id is not null and source = 'consultant_link' and cancelled_at is null
      group by 1, 2
    )
    select coalesce(c.consultant_id, r.consultant_id) consultant_id, coalesce(c.d, r.d)::text d,
      coalesce(c.n, 0) clicks, coalesce(r.n, 0) regs
    from c full outer join r on r.consultant_id = c.consultant_id and r.d = c.d
    order by 2
  `);
  if (rows.length === 0) return { days: [], series: {} };
  const seminarDay = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(startsAt);
  const today = todayIn(timeZone);
  const first = String(rows[0].d).slice(0, 10);
  const last = String(rows[rows.length - 1].d).slice(0, 10);
  const to = [last, today < seminarDay ? today : seminarDay].sort().at(-1)!;
  let days = fillDays([], first, to).map((p) => p.day);
  if (days.length > 60) days = days.slice(-60);
  const byConsultant = new Map<string, Map<string, { clicks: number; regs: number }>>();
  for (const r of rows) {
    const id = r.consultant_id as string;
    if (!byConsultant.has(id)) byConsultant.set(id, new Map());
    byConsultant.get(id)!.set(String(r.d).slice(0, 10), { clicks: num(r.clicks), regs: num(r.regs) });
  }
  const series: Record<string, ConsultantDayPoint[]> = {};
  for (const [id, m] of byConsultant) series[id] = days.map((day) => ({ day, ...(m.get(day) ?? { clicks: 0, regs: 0 }) }));
  return { days, series };
}

export type ChannelRow = { consultantId: string | null; channel: string | null; clicks: number; regs: number };

/**
 * Registration-page visits (form opens) and registrations per traffic channel, split by the link
 * used: consultantId = that consultant's own link, null = the general link (incl. pool registrants).
 * channel null = recorded before channel tracking started (13 Dec 2026).
 */
export async function seminarChannels(db: DB, seminarId: string): Promise<ChannelRow[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`
    select consultant_id, channel, sum(clicks) clicks, sum(regs) regs from (
      select consultant_id, channel, 1 clicks, 0 regs from link_clicks
      where seminar_id = ${seminarId} and action in ('form','quick_form')
      union all
      -- Pool registrants came through the general link: they count there, not for their consultant.
      select case when source = 'consultant_link' then consultant_id end, channel, 0, 1 from registrations
      where seminar_id = ${seminarId} and cancelled_at is null and source <> 'admin'
    ) x
    group by 1, 2
  `);
  return rows.map((r) => ({
    consultantId: (r.consultant_id as string) ?? null,
    channel: (r.channel as string) ?? null,
    clicks: num(r.clicks),
    regs: num(r.regs),
  }));
}
