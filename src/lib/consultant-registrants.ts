import { phoneSearchDigits } from "./phone";
import { sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";

/** Filters for the registrant list on the consultant detail page (all optional, from the query string). */
export type RegistrantFilter = {
  seminarId?: string;
  source?: "own" | "pool";
  /** YYYY-MM-DD, inclusive, in `timeZone`. */
  from?: string;
  to?: string;
  attendance?: "joined" | "absent" | "booked";
  q?: string;
};

export type ConsultantRegistrant = {
  id: string;
  seminarId: string;
  seminarTitle: string;
  seminarStartsAt: Date;
  source: "consultant_link" | "pool" | "admin";
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  whatsappConsent: boolean;
  createdAt: Date;
  joinedAt: Date | null;
  bookedAt: Date | null;
  /** Registrant whose invite link brought this person (lib/invite.ts). */
  invitedById: string | null;
  inviterName: string | null;
  /** People who registered through this person's invite link (not cancelled). */
  invitedCount: number;
};

export type ConsultantSeminarRow = {
  seminarId: string;
  title: string;
  startsAt: Date;
  status: string;
  linkViews: number;
  own: number;
  pool: number;
  total: number;
  joined: number;
  booked: number;
};

const num = (v: unknown) => Number(v ?? 0);
const date = (v: unknown) => (v == null ? null : new Date(v as string));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the filter from search params; anything malformed is dropped instead of failing the page. */
export function parseRegistrantFilter(sp: Record<string, string | string[] | undefined>): RegistrantFilter {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const s = one("s");
  const src = one("src");
  const from = one("from");
  const to = one("to");
  const att = one("att");
  return {
    seminarId: s && UUID.test(s) ? s : undefined,
    source: src === "own" || src === "pool" ? src : undefined,
    from: from && DAY.test(from) ? from : undefined,
    to: to && DAY.test(to) ? to : undefined,
    attendance: att === "joined" || att === "absent" || att === "booked" ? att : undefined,
    q: one("q")?.slice(0, 100),
  };
}

export const hasFilter = (f: RegistrantFilter) => Object.values(f).some((v) => v != null && v !== "");

/** Everyone attributed to the consultant: own link and pool / manually assigned, with attendance. */
export async function consultantRegistrants(
  db: DB,
  tenantId: string,
  consultantId: string,
  f: RegistrantFilter,
  timeZone: string,
  limit = 1000,
  offset = 0,
): Promise<ConsultantRegistrant[] & { total?: number }> {
  const where: SQL[] = [sql`r.tenant_id = ${tenantId}`, sql`r.consultant_id = ${consultantId}`];
  if (f.seminarId) where.push(sql`r.seminar_id = ${f.seminarId}`);
  if (f.source === "own") where.push(sql`r.source = 'consultant_link'`);
  if (f.source === "pool") where.push(sql`r.source <> 'consultant_link'`);
  if (f.from) where.push(sql`r.created_at >= (${f.from}::date)::timestamp at time zone ${timeZone}`);
  if (f.to) where.push(sql`r.created_at < (${f.to}::date + 1)::timestamp at time zone ${timeZone}`);
  if (f.attendance === "joined") where.push(sql`j.joined_at is not null`);
  if (f.attendance === "absent") where.push(sql`j.joined_at is null`);
  if (f.attendance === "booked") where.push(sql`j.booked_at is not null`);
  if (f.q) {
    const qDigits = phoneSearchDigits(f.q);
    where.push(
      sql`((r.first_name || ' ' || r.last_name || ' ' || r.email || ' ' || coalesce(r.phone, '')) ilike ${"%" + f.q.replace(/[\\%_]/g, (m) => "\\" + m) + "%"}${qDigits ? sql` or regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g') like ${"%" + qDigits + "%"}` : sql``})`,
    );
  }
  const rows = await db.execute<Record<string, unknown>>(sql`
    select r.id, r.seminar_id, s.title, s.starts_at, r.source, r.first_name, r.last_name, r.email, r.phone,
      r.whatsapp_consent, r.created_at, j.joined_at, j.booked_at, r.invited_by_registration_id,
      (select i.first_name || ' ' || i.last_name from registrations i where i.id = r.invited_by_registration_id) inviter_name,
      (select count(*)::int from registrations x where x.invited_by_registration_id = r.id and x.cancelled_at is null) invited_count,
      count(*) over()::int total_rows
    from registrations r
    join seminars s on s.id = r.seminar_id
    left join lateral (
      select min(l.created_at) filter (where l.action = 'meeting') joined_at,
             min(l.created_at) filter (where l.action = 'booking') booked_at
      from link_clicks l where l.registration_id = r.id
    ) j on true
    where ${sql.join(where, sql` and `)}
    order by r.created_at desc
    limit ${limit} offset ${offset}
  `);
  const out: ConsultantRegistrant[] & { total?: number } = rows.map((r) => ({
    id: r.id as string,
    seminarId: r.seminar_id as string,
    seminarTitle: r.title as string,
    seminarStartsAt: new Date(r.starts_at as string),
    source: r.source as ConsultantRegistrant["source"],
    firstName: r.first_name as string,
    lastName: r.last_name as string,
    email: r.email as string,
    phone: (r.phone as string) ?? null,
    whatsappConsent: Boolean(r.whatsapp_consent),
    createdAt: new Date(r.created_at as string),
    joinedAt: date(r.joined_at),
    bookedAt: date(r.booked_at),
    invitedById: (r.invited_by_registration_id as string) ?? null,
    inviterName: (r.inviter_name as string) ?? null,
    invitedCount: Number(r.invited_count ?? 0),
  }));
  /** All rows matching the filter (not only this page); 0 when the page is empty. */
  out.total = Number(rows[0]?.total_rows ?? 0);
  return out;
}

/** One row per seminar the consultant took part in (assigned, had registrations or link views). */
export async function consultantSeminars(db: DB, tenantId: string, consultantId: string): Promise<ConsultantSeminarRow[]> {
  const rows = await db.execute<Record<string, unknown>>(sql`
    with regs as (
      select r.seminar_id,
        count(*) filter (where r.source = 'consultant_link') own,
        count(*) filter (where r.source <> 'consultant_link') pool,
        count(*) total,
        count(*) filter (where exists (select 1 from link_clicks l where l.registration_id = r.id and l.action = 'meeting')) joined,
        count(*) filter (where exists (select 1 from link_clicks l where l.registration_id = r.id and l.action = 'booking')) booked
      from registrations r
      where r.tenant_id = ${tenantId} and r.consultant_id = ${consultantId}
      group by r.seminar_id
    ),
    views as (
      select seminar_id, count(*) n from link_clicks
      where tenant_id = ${tenantId} and consultant_id = ${consultantId} and link_type = 'consultant' and action in ('form','quick_form')
      group by seminar_id
    ),
    ids as (
      select seminar_id from regs
      union select seminar_id from views
      union select seminar_id from seminar_consultants where consultant_id = ${consultantId}
    )
    select s.id, s.title, s.starts_at, s.status,
      coalesce(v.n,0) views, coalesce(g.own,0) own, coalesce(g.pool,0) pool, coalesce(g.total,0) total,
      coalesce(g.joined,0) joined, coalesce(g.booked,0) booked
    from ids join seminars s on s.id = ids.seminar_id and s.tenant_id = ${tenantId}
    left join regs g on g.seminar_id = s.id
    left join views v on v.seminar_id = s.id
    order by s.starts_at desc
  `);
  return rows.map((r) => ({
    seminarId: r.id as string,
    title: r.title as string,
    startsAt: new Date(r.starts_at as string),
    status: r.status as string,
    linkViews: num(r.views),
    own: num(r.own),
    pool: num(r.pool),
    total: num(r.total),
    joined: num(r.joined),
    booked: num(r.booked),
  }));
}
