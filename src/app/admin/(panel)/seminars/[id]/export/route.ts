import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { adminActor, audit } from "@/lib/audit";
import { getAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";

const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV injection guard
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(_req: Request, ctx: RouteContext<"/admin/seminars/[id]/export">) {
  const me = await getAdmin();
  if (!me) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) return new Response("Not found", { status: 404 });
  const rows = await db
    .select({
      r: registrations,
      consultant: consultants.name,
      inviter: sql<string | null>`(select i.first_name || ' ' || i.last_name from registrations i where i.id = ${registrations.invitedByRegistrationId})`,
      invited: sql<number>`(select count(*)::int from registrations x where x.invited_by_registration_id = ${registrations.id} and x.cancelled_at is null)`,
    })
    .from(registrations)
    .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
    .where(eq(registrations.seminarId, s.id))
    .orderBy(asc(registrations.createdAt));
  // Exporting personal data is a sensitive operation: always on the audit trail.
  await audit({ actor: adminActor(me), action: "export.csv", level: "warn", entityType: "seminar", entityId: s.id, details: { rows: rows.length } });
  const fieldKeys = s.formFields.map((f) => f.key);
  const header = ["Vorname", "Nachname", "E-Mail", "Telefon", "Berater", "Quelle", "Eingeladen von", "Eingeladene", "Zeitzone", "Angemeldet", "Marketing", "WhatsApp", "Kontakt erlaubt", "Einwilligung (Fassung)", "Storniert", "Termin gebucht (Calendly)", ...s.formFields.map((f) => f.label)];
  const lines = [header.map(cell).join(";")];
  for (const { r, consultant, inviter, invited } of rows) {
    lines.push(
      [r.firstName, r.lastName, r.email, r.phone, consultant, r.source, inviter ?? "", invited, r.timezone, r.createdAt.toISOString(), r.marketingConsent ? "ja" : "nein", r.whatsappConsent ? "ja" : "nein", r.contactConsent ? "ja" : "nein", r.consentVersion, r.cancelledAt ? r.cancelledAt.toISOString() : "", r.appointmentBookedAt && !r.appointmentCancelledAt ? (r.appointmentStartsAt ?? r.appointmentBookedAt).toISOString() : "", ...fieldKeys.map((k) => r.answers[k])]
        .map(cell)
        .join(";"),
    );
  }
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${s.slug}-kayitlar.csv"`,
      "cache-control": "no-store",
    },
  });
}
