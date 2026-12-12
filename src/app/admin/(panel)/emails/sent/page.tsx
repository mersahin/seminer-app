import Link from "next/link";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { emailMessages, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { kindLabel, STATUS_LABELS, statusLabel } from "@/lib/email-log";
import { effectiveSteps } from "@/lib/reminders";
import { getEnv } from "@/lib/env";
import { smtp2goShare, smtp2goUsage } from "@/lib/smtp2go-quota";
import { formatInZone } from "@/lib/time";

const PAGE = 50;
const TONE = { ok: "bg-green-100 text-green-800", info: "bg-sky-100 text-sky-800", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-800", muted: "bg-zinc-100 text-zinc-600" };

/** Every email the system sent (or skipped), newest first, with filters. Admins and superadmins. */
export default async function SentEmailsPage({ searchParams }: PageProps<"/admin/emails/sent">) {
  const q = await searchParams;
  const s = (k: string) => (typeof q[k] === "string" ? (q[k] as string).trim() : "");
  const search = s("q").slice(0, 100);
  const kind = s("kind");
  const status = s("status");
  const seminarId = /^[0-9a-f-]{36}$/i.test(s("seminar")) ? s("seminar") : "";
  const page = Math.max(1, Number(s("page")) || 1);
  const tenant = await getTenant();
  const db = getDb();

  const where: SQL[] = [eq(emailMessages.tenantId, tenant.id)];
  if (search) where.push(or(ilike(sql`coalesce(${emailMessages.toEmail}, ${registrations.email})`, `%${search}%`), ilike(sql`${registrations.firstName} || ' ' || ${registrations.lastName}`, `%${search}%`))!);
  if (kind) where.push(kind === "reminder" ? sql`${emailMessages.kind} like 'reminder_%'` : eq(emailMessages.kind, kind as never));
  if (status) where.push(status === "problem" ? sql`${emailMessages.status} in ('failed','hard_bounce','soft_bounce','blocked','invalid_email','spam','error')` : eq(emailMessages.status, status));
  if (seminarId) where.push(eq(registrations.seminarId, seminarId));

  const rows = await db
    .select({
      id: emailMessages.id,
      kind: emailMessages.kind,
      status: emailMessages.status,
      createdAt: emailMessages.createdAt,
      openedAt: emailMessages.openedAt,
      clickedAt: emailMessages.clickedAt,
      subject: emailMessages.subject,
      toEmail: sql<string>`coalesce(${emailMessages.toEmail}, ${registrations.email})`,
      name: sql<string>`${registrations.firstName} || ' ' || ${registrations.lastName}`,
      seminarTitle: seminars.title,
      seminarId: seminars.id,
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(emailMessages)
    .innerJoin(registrations, eq(registrations.id, emailMessages.registrationId))
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(and(...where))
    .orderBy(desc(emailMessages.createdAt))
    .limit(PAGE)
    .offset((page - 1) * PAGE);
  const semList = await db
    .select({ id: seminars.id, title: seminars.title, startsAt: seminars.startsAt })
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenant.id), sql`exists (select 1 from registrations r where r.seminar_id = ${seminars.id})`))
    .orderBy(desc(seminars.startsAt))
    .limit(100);

  const total = rows[0]?.total ?? 0;
  const usage = getEnv().MAIL_PROVIDER === "smtp2go" ? await smtp2goUsage(getDb()).catch(() => null) : null;
  const usageShare = usage ? smtp2goShare(usage) : 0;
  const steps = effectiveSteps(tenant.reminderSteps);
  const href = (p: number) => {
    const u = new URLSearchParams(Object.entries({ q: search, kind, status, seminar: seminarId, page: String(p) }).filter(([, v]) => v && v !== "1"));
    return `/admin/emails/sent${u.size ? `?${u}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Gönderilen e-postalar</h1>
          <p className="text-sm text-ink-soft">Sistemin gönderdiği tüm e-postalar (en yeni üstte). Durum (teslim edildi, iade, spam) e-posta servisinden (SMTP2GO, yedekte Brevo) gelen bildirimlerle güncellenir.</p>
          {usage && (
            <p data-testid="smtp2go-usage" className={`mt-1 text-sm ${usageShare >= 0.8 ? "font-semibold text-red-700" : "text-ink-soft"}`}>
              SMTP2GO kullanımı: son 30 gün {usage.month}{usage.monthlyLimit ? ` / ${usage.monthlyLimit}` : ""}
              {usage.dailyLimit ? ` · son 24 saat ${usage.day} / ${usage.dailyLimit}` : ""}
              {usageShare >= 0.8 ? " · limit dolmak üzere, limitte gönderim Brevo'ya geçer" : ""}
            </p>
          )}
        </div>
        <Link href="/admin/emails" className="btn-secondary">E-posta şablonları</Link>
      </div>

      <form className="card flex flex-wrap items-end gap-3" method="get">
        <div>
          <label className="label" htmlFor="f-q">Alıcı</label>
          <input id="f-q" name="q" defaultValue={search} placeholder="ad veya e-posta (danışman da)" className="input !w-56" />
        </div>
        <div>
          <label className="label" htmlFor="f-seminar">Seminer</label>
          <select id="f-seminar" name="seminar" defaultValue={seminarId} className="input !w-56">
            <option value="">Tümü</option>
            {semList.map((x) => (
              <option key={x.id} value={x.id}>{x.title} · {formatInZone(x.startsAt, "Europe/Berlin").split(",")[0]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-kind">Tür</label>
          <select id="f-kind" name="kind" defaultValue={kind} className="input !w-48">
            <option value="">Tümü</option>
            <option value="confirmation">Kayıt onayı</option>
            <option value="resend">Kayıt onayı (tekrar)</option>
            <option value="reminder">Hatırlatmalar</option>
            <option value="starting_now">Başlıyoruz</option>
            <option value="reminder_waiting">Sizi bekliyoruz</option>
            <option value="reminder_missed">Sizi göremedik</option>
            <option value="consultant_notice">Danışman bildirimi</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-status">Durum</label>
          <select id="f-status" name="status" defaultValue={status} className="input !w-48">
            <option value="">Tümü</option>
            <option value="problem">Sorunlu (hata, iade, spam)</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
        <button className="btn">Filtrele</button>
        {(search || kind || status || seminarId) && <Link href="/admin/emails/sent" className="text-sm underline">Temizle</Link>}
      </form>

      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left">
            <tr>
              <th className="p-3">Zaman</th>
              <th className="p-3">Alıcı</th>
              <th className="p-3">E-posta</th>
              <th className="p-3">Seminer</th>
              <th className="p-3">Durum</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const st = statusLabel(r.status);
              return (
                <tr key={r.id} className="border-t border-ink/5 align-top">
                  <td className="whitespace-nowrap p-3 text-zinc-600">{formatInZone(r.createdAt, "Europe/Berlin")}</td>
                  <td className="p-3">
                    {r.kind === "consultant_notice" ? (
                      <>
                        <div className="font-semibold">{r.toEmail}</div>
                        <div className="text-xs text-zinc-500">danışmana · katılımcı: {r.name}</div>
                      </>
                    ) : (
                      <>
                        <div className="font-semibold">{r.name}</div>
                        <div className="text-xs text-zinc-500">{r.toEmail}</div>
                      </>
                    )}
                  </td>
                  <td className="p-3">
                    <div>{kindLabel(r.kind, steps)}</div>
                    {r.subject && <div className="text-xs text-zinc-500">{r.subject}</div>}
                  </td>
                  <td className="p-3"><Link className="hover:underline" href={`/admin/seminars/${r.seminarId}`}>{r.seminarTitle}</Link></td>
                  <td className="p-3"><span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${TONE[st.tone]}`}>{st.label}</span></td>
                  <td className="p-3 text-right"><Link className="btn-secondary px-3 py-1 text-xs" href={`/admin/emails/sent/${r.id}`}>Görüntüle</Link></td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-zinc-500">Bu filtreyle e-posta yok.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {total > PAGE && (
        <div className="flex items-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary px-3 py-1" href={href(page - 1)}>← Önceki</Link>}
          <span>Sayfa {page} / {Math.ceil(total / PAGE)} · {total} e-posta</span>
          {page * PAGE < total && <Link className="btn-secondary px-3 py-1" href={href(page + 1)}>Sonraki →</Link>}
        </div>
      )}
      {total > 0 && total <= PAGE && <p className="text-sm text-zinc-500">{total} e-posta</p>}
    </div>
  );
}
