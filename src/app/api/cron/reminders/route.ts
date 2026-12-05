import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { sendRegistrationEmail, type EmailKind } from "@/lib/email";
import { getEnv } from "@/lib/env";

const MIN = 60_000;

/** Called every 15 minutes by the Worker cron trigger (see worker.ts). */
export async function GET(req: Request) {
  const secret = getEnv().CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Forbidden", { status: 403 });
  }
  const db = getDb();
  const tenant = await getTenant();
  const now = Date.now();
  const windows: { kind: EmailKind; from: number; to: number }[] = [
    { kind: "reminder_24h", from: now + 23 * 60 * MIN, to: now + 25 * 60 * MIN },
    { kind: "reminder_1h", from: now + 30 * MIN, to: now + 75 * MIN },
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
          // registered at least 2h before, otherwise the confirmation is enough
          lt(registrations.createdAt, new Date(now - 120 * MIN)),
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
  return Response.json({ ok: true, ...result });
}
