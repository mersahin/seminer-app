import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { adminActor, audit } from "@/lib/audit";
import { getAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";
import { personalLink } from "@/lib/email";
import { isWaStage, waLink, waMessage, waNumber } from "@/lib/whatsapp";

const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV injection guard
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(req: Request, ctx: RouteContext<"/admin/seminars/[id]/whatsapp/export">) {
  const me = await getAdmin();
  if (!me) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const stageRaw = new URL(req.url).searchParams.get("stage");
  const stage = isWaStage(stageRaw) ? stageRaw : "1d";
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) return new Response("Not found", { status: 404 });
  const rows = await db
    .select({ r: registrations, consultant: consultants.name })
    .from(registrations)
    .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
    .where(and(eq(registrations.seminarId, s.id), eq(registrations.whatsappConsent, true), isNull(registrations.cancelledAt)))
    .orderBy(asc(registrations.createdAt));
  await audit({ actor: adminActor(me), action: "export.whatsapp", level: "warn", entityType: "seminar", entityId: s.id, details: { rows: rows.length, stage } });
  const brand = tenant.senderName || tenant.name;
  const lines = [["Ad", "Soyad", "Telefon", "WhatsApp", "Danışman", "Mesaj", "WhatsApp linki"].map(cell).join(";")];
  for (const { r, consultant } of rows) {
    const num = waNumber(r.phone);
    const text = waMessage({ stage, locale: s.locale, firstName: r.firstName, title: s.title, startsAt: s.startsAt, timezone: s.timezone, link: personalLink(r.token), brand });
    lines.push([r.firstName, r.lastName, r.phone, num ? `+${num}` : "", consultant, text, num ? waLink(num, text) : ""].map(cell).join(";"));
  }
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${s.slug}-whatsapp.csv"`,
      "cache-control": "no-store",
    },
  });
}
