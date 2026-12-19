import { sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { berlinToday } from "./lead-followup";
import { isFollowupStatus, type FollowupStatus } from "./lead-followup-status";
import { phoneSearchDigits } from "./phone";

/**
 * Leads = everyone who ever registered, one row per e-mail address (registrations.email_normalized).
 * Read-only views over existing tables: no new columns, nothing is written here.
 *
 * Consent shown for a lead is the one given on its LATEST registration (the most recent expression of
 * will). Unsubscribing (email_preferences) already clears the optional consents on every registration.
 */

export type LeadFilter = {
  q?: string;
  /** contact = may be contacted (e-mail/phone/WhatsApp), email = e-mail updates, whatsapp, none = no optional consent */
  consent?: "contact" | "email" | "whatsapp" | "none";
  attendance?: "joined" | "absent" | "booked";
  /** Registered for more than one seminar. */
  repeat?: boolean;
  consultantId?: string;
  seminarId?: string;
  /** Follow-up status (lead_followups); "new" also matches leads without a follow-up row. */
  status?: FollowupStatus;
  /** Follow-up day is today or past. */
  due?: boolean;
};

export type LeadRow = {
  /** Latest registration id; the lead page URL uses it (no e-mail in URLs). */
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  seminars: number;
  joined: number;
  booked: boolean;
  cancelled: number;
  firstAt: Date;
  lastAt: Date;
  firstSource: "consultant_link" | "pool" | "admin";
  firstConsultant: string | null;
  firstSeminar: string;
  lastSeminar: string;
  lastConsultant: string | null;
  contactConsent: boolean;
  marketingConsent: boolean;
  whatsappConsent: boolean;
  unsubscribed: string[];
  followupStatus: FollowupStatus;
  followUpOn: string | null;
};

export type LeadStats = { total: number; contact: number; whatsapp: number; repeat: number; joined: number; due: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string | undefined | null): s is string => !!s && UUID.test(s);
const num = (v: unknown) => Number(v ?? 0);
const like = (q: string) => "%" + q.replace(/[\\%_]/g, (m) => "\\" + m) + "%";

export function parseLeadFilter(sp: Record<string, string | string[] | undefined>): LeadFilter {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const consent = one("consent");
  const att = one("att");
  const c = one("c");
  const s = one("s");
  return {
    q: one("q")?.slice(0, 100),
    consent: consent === "contact" || consent === "email" || consent === "whatsapp" || consent === "none" ? consent : undefined,
    attendance: att === "joined" || att === "absent" || att === "booked" ? att : undefined,
    repeat: one("repeat") === "1" || undefined,
    consultantId: isUuid(c) ? c : undefined,
    seminarId: isUuid(s) ? s : undefined,
    status: isFollowupStatus(one("st")) ? (one("st") as FollowupStatus) : undefined,
    due: one("due") === "1" || undefined,
  };
}

export const hasLeadFilter = (f: LeadFilter) => Object.values(f).some((v) => v != null && v !== "" && v !== false);

function whereFor(f: LeadFilter): SQL[] {
  const where: SQL[] = [];
  if (f.q) {
    const digits = phoneSearchDigits(f.q);
    // Any registration of the lead may match (old name / old address / old phone).
    where.push(sql`exists (select 1 from b x where x.email_normalized = agg.email_normalized and (
      (x.first_name || ' ' || x.last_name || ' ' || x.email || ' ' || coalesce(x.phone, '')) ilike ${like(f.q)}
      ${digits ? sql`or regexp_replace(coalesce(x.phone, ''), '[^0-9]', '', 'g') like ${"%" + digits + "%"}` : sql``}))`);
  }
  if (f.consent === "contact") where.push(sql`l.contact_consent`);
  if (f.consent === "email") where.push(sql`l.marketing_consent`);
  if (f.consent === "whatsapp") where.push(sql`l.whatsapp_consent`);
  if (f.consent === "none") where.push(sql`not (l.contact_consent or l.marketing_consent or l.whatsapp_consent)`);
  if (f.attendance === "joined") where.push(sql`agg.joined_n > 0`);
  if (f.attendance === "absent") where.push(sql`agg.joined_n = 0`);
  if (f.attendance === "booked") where.push(sql`agg.booked`);
  if (f.repeat) where.push(sql`agg.n > 1`);
  if (f.consultantId) where.push(sql`exists (select 1 from b x where x.email_normalized = agg.email_normalized and x.consultant_id = ${f.consultantId})`);
  if (f.seminarId) where.push(sql`exists (select 1 from b x where x.email_normalized = agg.email_normalized and x.seminar_id = ${f.seminarId})`);
  if (f.status) where.push(f.status === "new" ? sql`coalesce(fu.status, 'new') = 'new'` : sql`fu.status = ${f.status}`);
  if (f.due) where.push(sql`fu.follow_up_on <= ${berlinToday()}::date`);
  return where;
}

/** One page of leads, newest activity first, plus the number of leads matching the filter. */
export async function listLeads(
  db: DB,
  tenantId: string,
  f: LeadFilter,
  page = 1,
  pageSize = 100,
): Promise<{ rows: LeadRow[]; total: number }> {
  const where = whereFor(f);
  const rows = await db.execute<Record<string, unknown>>(sql`
    ${leadCte(tenantId)}
    select agg.*, l.id last_id, l.first_name, l.last_name, l.email, l.phone, l.title last_title, l.cname last_cname,
      l.contact_consent, l.marketing_consent, l.whatsapp_consent,
      f.source first_source, f.cname first_cname, f.title first_title,
      p.unsubscribed, fu.status fu_status, fu.follow_up_on::text fu_on, count(*) over () total_n
    from agg
    join b l on l.email_normalized = agg.email_normalized and l.rn_last = 1
    join b f on f.email_normalized = agg.email_normalized and f.rn_first = 1
    left join email_preferences p on p.tenant_id = ${tenantId} and p.email_normalized = agg.email_normalized
    left join lead_followups fu on fu.tenant_id = ${tenantId} and fu.email_normalized = agg.email_normalized
    ${where.length ? sql`where ${sql.join(where, sql` and `)}` : sql``}
    order by ${f.due ? sql`fu.follow_up_on asc,` : sql``} agg.last_at desc, l.id
    limit ${pageSize} offset ${(Math.max(1, page) - 1) * pageSize}
  `);
  return {
    total: num(rows[0]?.total_n),
    rows: rows.map((r) => ({
      id: r.last_id as string,
      firstName: r.first_name as string,
      lastName: r.last_name as string,
      email: r.email as string,
      phone: (r.phone as string) ?? null,
      seminars: num(r.n),
      joined: num(r.joined_n),
      booked: Boolean(r.booked),
      cancelled: num(r.cancelled_n),
      firstAt: new Date(r.first_at as string),
      lastAt: new Date(r.last_at as string),
      firstSource: r.first_source as LeadRow["firstSource"],
      firstConsultant: (r.first_cname as string) ?? null,
      firstSeminar: r.first_title as string,
      lastSeminar: r.last_title as string,
      lastConsultant: (r.last_cname as string) ?? null,
      contactConsent: Boolean(r.contact_consent),
      marketingConsent: Boolean(r.marketing_consent),
      whatsappConsent: Boolean(r.whatsapp_consent),
      unsubscribed: (r.unsubscribed as string[]) ?? [],
      followupStatus: isFollowupStatus(r.fu_status) ? r.fu_status : "new",
      followUpOn: (r.fu_on as string) ?? null,
    })),
  };
}

/** Shared CTEs: every registration of the tenant with seminar, consultant and personal-link activity; `agg` = one row per address. */
const leadCte = (tenantId: string) => sql`
  with clicks as (
    select registration_id,
      bool_or(action = 'meeting') joined,
      bool_or(action = 'booking') booked
    from link_clicks
    where tenant_id = ${tenantId} and registration_id is not null and action in ('meeting', 'booking')
    group by registration_id
  ),
  b as (
    select r.id, r.email_normalized, r.first_name, r.last_name, r.email, r.phone, r.source, r.consultant_id,
      r.seminar_id, r.created_at, r.cancelled_at, r.marketing_consent, r.whatsapp_consent, r.contact_consent,
      s.title, c.name cname,
      coalesce(k.joined, false) joined, coalesce(k.booked, false) booked,
      row_number() over (partition by r.email_normalized order by r.created_at desc, r.id) rn_last,
      row_number() over (partition by r.email_normalized order by r.created_at asc, r.id) rn_first
    from registrations r
    join seminars s on s.id = r.seminar_id
    left join consultants c on c.id = r.consultant_id
    left join clicks k on k.registration_id = r.id
    where r.tenant_id = ${tenantId}
  ),
  agg as (
    select email_normalized,
      count(*) n,
      count(*) filter (where joined) joined_n,
      bool_or(booked) booked,
      count(*) filter (where cancelled_at is not null) cancelled_n,
      min(created_at) first_at,
      max(created_at) last_at
    from b group by email_normalized
  )`;

/** Headline numbers for the whole lead base (unfiltered). */
export async function leadStats(db: DB, tenantId: string): Promise<LeadStats> {
  const [r] = await db.execute<Record<string, unknown>>(sql`
    ${leadCte(tenantId)}
    select count(*) total,
      count(*) filter (where l.contact_consent) contact,
      count(*) filter (where l.whatsapp_consent) whatsapp,
      count(*) filter (where agg.n > 1) repeat,
      count(*) filter (where agg.joined_n > 0) joined,
      count(*) filter (where fu.follow_up_on <= ${berlinToday()}::date) due
    from agg join b l on l.email_normalized = agg.email_normalized and l.rn_last = 1
    left join lead_followups fu on fu.tenant_id = ${tenantId} and fu.email_normalized = agg.email_normalized
  `);
  return { total: num(r?.total), contact: num(r?.contact), whatsapp: num(r?.whatsapp), repeat: num(r?.repeat), joined: num(r?.joined), due: num(r?.due) };
}

// ---------------------------------------------------------------------------------------------
// Lead detail

export type LeadRegistration = {
  id: string;
  seminarId: string;
  seminarTitle: string;
  seminarStartsAt: Date;
  seminarStatus: string;
  source: "consultant_link" | "pool" | "admin";
  consultantId: string | null;
  consultantName: string | null;
  consultantDeleted: boolean;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  timezone: string | null;
  consentPrivacyAt: Date;
  consentVersion: string;
  marketingConsent: boolean;
  whatsappConsent: boolean;
  contactConsent: boolean;
  cancelledAt: Date | null;
  cancelSource: string | null;
  createdAt: Date;
  joinedAt: Date | null;
  bookedAt: Date | null;
  /** Calendly webhook: appointment actually booked / its time / cancelled. */
  appointmentBookedAt: Date | null;
  appointmentStartsAt: Date | null;
  appointmentCancelledAt: Date | null;
  /** Invite chain (lib/invite.ts): who brought this registration, and whom it brought. */
  invitedBy: { id: string; name: string } | null;
  invitees: { id: string; name: string; cancelled: boolean }[];
};

export type LeadEvent = {
  at: Date;
  kind: "registered" | "click" | "email" | "cancelled" | "audit" | "inbox";
  registrationId: string | null;
  /** Machine value: click action, email kind, audit action, inbox direction. */
  type: string;
  status?: string | null;
  refId?: string | null;
  details?: Record<string, unknown>;
};

export type Lead = {
  emailNormalized: string;
  registrations: LeadRegistration[];
  events: LeadEvent[];
  unsubscribed: string[];
  unsubscribedAt: Date | null;
  /** Other leads (different address) that used the same phone number. */
  samePhone: { id: string; name: string; email: string }[];
};

const date = (v: unknown) => (v == null ? null : new Date(v as string));

/**
 * Everything about the person behind a registration: all registrations with the same address and a
 * merged timeline. Queries run one after another (Workers + Hyperdrive hang with many in parallel).
 */
export async function getLead(db: DB, tenantId: string, registrationId: string): Promise<Lead | null> {
  if (!isUuid(registrationId)) return null;
  const [key] = await db.execute<{ email_normalized: string }>(
    sql`select email_normalized from registrations where id = ${registrationId} and tenant_id = ${tenantId}`,
  );
  if (!key) return null;
  const em = key.email_normalized;

  const regRows = await db.execute<Record<string, unknown>>(sql`
    select r.*, s.title, s.starts_at, s.status seminar_status, c.name cname, c.deleted_at c_deleted,
      j.joined_at, j.booked_at,
      (select i.first_name || ' ' || i.last_name from registrations i where i.id = r.invited_by_registration_id) inviter_name,
      (select coalesce(json_agg(json_build_object('id', x.id, 'name', x.first_name || ' ' || x.last_name, 'cancelled', x.cancelled_at is not null) order by x.created_at), '[]'::json)
        from registrations x where x.invited_by_registration_id = r.id) invitees
    from registrations r
    join seminars s on s.id = r.seminar_id
    left join consultants c on c.id = r.consultant_id
    left join lateral (
      select min(l.created_at) filter (where l.action = 'meeting') joined_at,
             min(l.created_at) filter (where l.action = 'booking') booked_at
      from link_clicks l where l.registration_id = r.id
    ) j on true
    where r.tenant_id = ${tenantId} and r.email_normalized = ${em}
    order by r.created_at asc
  `);
  const registrations: LeadRegistration[] = regRows.map((r) => ({
    id: r.id as string,
    seminarId: r.seminar_id as string,
    seminarTitle: r.title as string,
    seminarStartsAt: new Date(r.starts_at as string),
    seminarStatus: r.seminar_status as string,
    source: r.source as LeadRegistration["source"],
    consultantId: (r.consultant_id as string) ?? null,
    consultantName: (r.cname as string) ?? null,
    consultantDeleted: r.c_deleted != null,
    firstName: r.first_name as string,
    lastName: r.last_name as string,
    email: r.email as string,
    phone: (r.phone as string) ?? null,
    timezone: (r.timezone as string) ?? null,
    consentPrivacyAt: new Date(r.consent_privacy_at as string),
    consentVersion: r.consent_version as string,
    marketingConsent: Boolean(r.marketing_consent),
    whatsappConsent: Boolean(r.whatsapp_consent),
    contactConsent: Boolean(r.contact_consent),
    cancelledAt: date(r.cancelled_at),
    cancelSource: (r.cancel_source as string) ?? null,
    createdAt: new Date(r.created_at as string),
    joinedAt: date(r.joined_at),
    bookedAt: date(r.booked_at),
    appointmentBookedAt: date(r.appointment_booked_at),
    appointmentStartsAt: date(r.appointment_starts_at),
    appointmentCancelledAt: date(r.appointment_cancelled_at),
    invitedBy: r.invited_by_registration_id ? { id: r.invited_by_registration_id as string, name: (r.inviter_name as string) ?? "silinmiş kayıt" } : null,
    invitees: (typeof r.invitees === "string" ? JSON.parse(r.invitees) : (r.invitees ?? [])) as LeadRegistration["invitees"],
  }));
  const ids = registrations.map((r) => r.id);
  const idList = sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
  const idText = sql.join(ids.map((i) => sql`${i}`), sql`, `);

  // One query for the whole timeline (union of all sources), newest first.
  const evRows = await db.execute<Record<string, unknown>>(sql`
    select * from (
      select l.created_at at, 'click' kind, l.registration_id::text reg, l.action type, l.phase status, null::text ref, null::jsonb details
        from link_clicks l where l.tenant_id = ${tenantId} and l.registration_id in (${idList})
      union all
      select coalesce(e.sent_at, e.created_at), 'email', e.registration_id::text, e.kind, e.status, e.id::text,
        jsonb_build_object('openedAt', e.opened_at, 'clickedAt', e.clicked_at, 'deliveredAt', e.delivered_at, 'subject', e.subject)
        from email_messages e where e.tenant_id = ${tenantId} and e.registration_id in (${idList})
      union all
      select a.created_at, 'audit', a.entity_id, a.action, a.actor_type, a.actor_label, a.details
        from audit_log a where a.tenant_id = ${tenantId} and a.entity_type = 'registration' and a.entity_id in (${idText})
          and a.action not in ('registration.create')
      union all
      select m.created_at, 'inbox', null, m.direction, m.calendar_reply, m.thread_id::text, jsonb_build_object('subject', m.subject, 'id', m.id)
        from inbox_messages m where m.tenant_id = ${tenantId}
          and (lower(m.from_email) = ${em} or (m.direction = 'out' and lower(m.to_email) = ${em}))
    ) t order by at desc limit 500
  `);
  const events: LeadEvent[] = evRows.map((r) => ({
    at: new Date(r.at as string),
    kind: r.kind as LeadEvent["kind"],
    registrationId: (r.reg as string) ?? null,
    type: r.type as string,
    status: (r.status as string) ?? null,
    refId: (r.ref as string) ?? null,
    details: (r.details as Record<string, unknown>) ?? undefined,
  }));
  for (const r of registrations) {
    events.push({ at: r.createdAt, kind: "registered", registrationId: r.id, type: r.source });
    if (r.cancelledAt && !events.some((e) => e.kind === "audit" && e.type === "registration.cancel" && e.registrationId === r.id)) {
      events.push({ at: r.cancelledAt, kind: "cancelled", registrationId: r.id, type: r.cancelSource ?? "admin" });
    }
  }
  events.sort((a, b) => b.at.getTime() - a.at.getTime());

  const phones = [...new Set(registrations.map((r) => r.phone?.replace(/\D/g, "").replace(/^0+/, "")).filter((p): p is string => !!p && p.length >= 8))];
  const tail = phones.map((p) => p.slice(-9));
  const [extra] = await db.execute<Record<string, unknown>>(sql`
    select
      (select row_to_json(p) from (select unsubscribed, updated_at from email_preferences where tenant_id = ${tenantId} and email_normalized = ${em}) p) pref,
      ${
        tail.length
          ? sql`(select coalesce(json_agg(x), '[]') from (
              select distinct on (r.email_normalized) r.id, r.first_name || ' ' || r.last_name as name, r.email
              from registrations r
              where r.tenant_id = ${tenantId} and r.email_normalized <> ${em} and r.phone is not null
                and right(regexp_replace(r.phone, '[^0-9]', '', 'g'), 9) in (${sql.join(tail.map((t) => sql`${t}`), sql`, `)})
              order by r.email_normalized, r.created_at desc limit 20) x)`
          : sql`'[]'::json`
      } same_phone
  `);
  const pref = (extra?.pref as { unsubscribed: string[]; updated_at: string } | null) ?? null;
  return {
    emailNormalized: em,
    registrations,
    events,
    unsubscribed: pref?.unsubscribed ?? [],
    unsubscribedAt: pref?.unsubscribed?.length ? date(pref.updated_at) : null,
    samePhone: ((extra?.same_phone as { id: string; name: string; email: string }[]) ?? []),
  };
}
