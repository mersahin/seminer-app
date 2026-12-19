import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { emailMessages, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { kindLabel, providerOf, statusLabel } from "@/lib/email-log";
import { effectiveSteps } from "@/lib/reminders";
import { formatInZone } from "@/lib/time";

/** One sent email: who, when, what happened to it, and the content exactly as it was sent. */
export default async function SentEmailPage({ params }: PageProps<"/admin/emails/sent/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tenant = await getTenant();
  const [m] = await getDb()
    .select({
      kind: emailMessages.kind,
      status: emailMessages.status,
      error: emailMessages.error,
      subject: emailMessages.subject,
      bodyHtml: emailMessages.bodyHtml,
      createdAt: emailMessages.createdAt,
      sentAt: emailMessages.sentAt,
      providerMessageId: emailMessages.providerMessageId,
      deliveredAt: emailMessages.deliveredAt,
      openedAt: emailMessages.openedAt,
      clickedAt: emailMessages.clickedAt,
      toEmail: sql<string>`coalesce(${emailMessages.toEmail}, ${registrations.email})`,
      name: sql<string>`${registrations.firstName} || ' ' || ${registrations.lastName}`,
      seminarId: seminars.id,
      seminarTitle: seminars.title,
    })
    .from(emailMessages)
    .innerJoin(registrations, eq(registrations.id, emailMessages.registrationId))
    .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
    .where(and(eq(emailMessages.id, id), eq(emailMessages.tenantId, tenant.id)))
    .limit(1);
  if (!m) notFound();
  const st = statusLabel(m.status);
  const t = (d: Date | null) => (d ? formatInZone(d, "Europe/Berlin") : "–");
  return (
    <div className="space-y-4">
      <Link href="/admin/emails/sent" className="text-sm text-ink-soft hover:underline">← Gönderilen e-postalar</Link>
      <h1 className="text-2xl font-bold">{m.subject ?? kindLabel(m.kind, effectiveSteps(tenant.reminderSteps))}</h1>
      <section className="card grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div><span className="text-zinc-500">Alıcı:</span> <b>{m.name}</b> &lt;{m.toEmail}&gt;</div>
        <div><span className="text-zinc-500">Seminer:</span> <Link className="underline" href={`/admin/seminars/${m.seminarId}`}>{m.seminarTitle}</Link></div>
        <div><span className="text-zinc-500">Tür:</span> {kindLabel(m.kind, effectiveSteps(tenant.reminderSteps))}</div>
        <div><span className="text-zinc-500">Durum:</span> <b>{st.label}</b>{m.error ? ` · ${m.error}` : ""}</div>
        <div><span className="text-zinc-500">Oluşturuldu:</span> {t(m.createdAt)}</div>
        <div><span className="text-zinc-500">Gönderildi:</span> {t(m.sentAt)}{m.providerMessageId && providerOf(m.providerMessageId) ? ` · ${providerOf(m.providerMessageId)}` : ""}</div>
        <div><span className="text-zinc-500">Teslim:</span> {t(m.deliveredAt)}</div>
        <div><span className="text-zinc-500">Açıldı / tıklandı:</span> {t(m.openedAt)} / {t(m.clickedAt)}</div>
      </section>
      <section className="card space-y-2">
        <h2 className="font-semibold">İçerik</h2>
        {m.bodyHtml ? (
          <iframe title="Gönderilen e-posta" sandbox="" srcDoc={m.bodyHtml} className="h-[640px] w-full rounded-lg border border-ink/10 bg-white" />
        ) : (
          <p className="text-sm text-zinc-500">
            {m.status === "unsubscribed" ? "Kişi bu türden çıktığı için gönderilmedi." : "İçerik kaydedilmemiş (bu ekran eklenmeden önce gönderildi)."}
          </p>
        )}
      </section>
    </div>
  );
}
