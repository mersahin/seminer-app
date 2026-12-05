import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";

const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV injection guard
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(_req: Request, ctx: RouteContext<"/admin/seminars/[id]/export">) {
  if (!(await getAdmin())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) return new Response("Not found", { status: 404 });
  const rows = await db
    .select({ r: registrations, consultant: consultants.name })
    .from(registrations)
    .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
    .where(eq(registrations.seminarId, s.id))
    .orderBy(asc(registrations.createdAt));
  const fieldKeys = s.formFields.map((f) => f.key);
  const header = ["Vorname", "Nachname", "E-Mail", "Telefon", "Berater", "Quelle", "Zeitzone", "Angemeldet", "Marketing", ...s.formFields.map((f) => f.label)];
  const lines = [header.map(cell).join(";")];
  for (const { r, consultant } of rows) {
    lines.push(
      [r.firstName, r.lastName, r.email, r.phone, consultant, r.source, r.timezone, r.createdAt.toISOString(), r.marketingConsent ? "ja" : "nein", ...fieldKeys.map((k) => r.answers[k])]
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
