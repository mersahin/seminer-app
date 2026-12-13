import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { adminUsers, consultants, inboxMessages, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { senderFor } from "@/lib/email";
import { formatInZone } from "@/lib/time";
import { setRegistrationCancelledAction } from "@/app/admin/actions";
import { markThreadRead, markThreadUnreadAction } from "../actions";
import { ReplyForm } from "../ReplyForm";

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Images and other remote content stay blocked in the preview (tracking pixels); links open in a new tab. */
const safeHtml = (html: string) =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'"><base target="_blank">${html}`;

/** One conversation: every incoming mail and every reply sent from the panel, oldest first, then the reply box. */
export default async function InboxThreadPage({ params }: PageProps<"/admin/inbox/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tenant = await getTenant();
  const msgs = await getDb()
    .select({ m: inboxMessages, by: adminUsers.name, byEmail: adminUsers.email })
    .from(inboxMessages)
    .leftJoin(adminUsers, eq(adminUsers.id, inboxMessages.sentBy))
    .where(and(eq(inboxMessages.tenantId, tenant.id), eq(inboxMessages.threadId, id)))
    .orderBy(asc(inboxMessages.createdAt));
  if (!msgs.length) notFound();
  await markThreadRead(id);
  const lastIn = [...msgs].reverse().find((x) => x.m.direction === "in")?.m;
  const sender = senderFor(tenant);
  const subject = msgs.find((x) => x.m.direction === "in")?.m.subject || "(konu yok)";
  const calendar = [...msgs].reverse().find((x) => x.m.calendarReply)?.m.calendarReply ?? null;
  // Registrations of the people who wrote in this conversation (same email address).
  const senders = [...new Set(msgs.filter((x) => x.m.direction === "in").flatMap((x) => [x.m.fromEmail, x.m.replyTo]).filter((e): e is string => !!e))];
  const regs = senders.length
    ? await getDb()
        .select({
          id: registrations.id,
          firstName: registrations.firstName,
          lastName: registrations.lastName,
          email: registrations.email,
          phone: registrations.phone,
          createdAt: registrations.createdAt,
          seminarId: seminars.id,
          seminarTitle: seminars.title,
          startsAt: seminars.startsAt,
          consultant: consultants.name,
          cancelledAt: registrations.cancelledAt,
          cancelSource: registrations.cancelSource,
        })
        .from(registrations)
        .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
        .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
        .where(and(eq(registrations.tenantId, tenant.id), inArray(registrations.emailNormalized, senders)))
        .orderBy(desc(registrations.createdAt))
        .limit(20)
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/inbox" className="text-sm text-ink-soft hover:underline">← Gelen kutusu</Link>
        <form action={markThreadUnreadAction}>
          <input type="hidden" name="threadId" value={id} />
          <button className="text-sm text-ink-soft underline">Okunmadı olarak işaretle</button>
        </form>
      </div>
      <h1 className="text-2xl font-bold">{subject}</h1>

      {regs.length > 0 ? (
        <section className="card border-l-4 border-l-sky-600 text-sm">
          <h2 className="mb-1 font-semibold">{regs.every((r) => r.cancelledAt) ? "Kaydı iptal edilmiş katılımcı" : "Kayıtlı katılımcı"}</h2>
          {calendar && (
            <p className={`mb-2 rounded px-2 py-1 ${calendar === "declined" ? "bg-red-50 text-red-900" : "bg-green-50 text-green-900"}`}>
              {calendar === "declined"
                ? "Bu kişi takvim davetini reddetti (\"Abgesagt\"). Kaydı otomatik iptal edildi: hatırlatma gitmez, istatistikte sayılmaz. Yanlışsa aşağıdan geri alabilirsiniz."
                : "Bu kişi takvim davetini kabul etti."}
            </p>
          )}
          <ul className="space-y-1">
            {regs.map((r) => (
              <li key={r.id}>
                <b>{r.firstName} {r.lastName}</b> &lt;{r.email}&gt;{r.phone ? ` · ${r.phone}` : ""} ·{" "}
                <Link className="underline" href={`/admin/seminars/${r.seminarId}`}>{r.seminarTitle}</Link> ({formatInZone(r.startsAt, "Europe/Berlin").split(",")[0]})
                {" · "}Danışman: {r.consultant ?? "havuz / atanmadı"}
                <span className="text-zinc-500"> · kayıt {formatInZone(r.createdAt, "Europe/Berlin")}</span>
                {r.cancelledAt && (
                  <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">
                    iptal{r.cancelSource === "calendar" ? " (takvim)" : ""} · {formatInZone(r.cancelledAt, "Europe/Berlin")}
                  </span>
                )}
                <form action={setRegistrationCancelledAction} className="ml-2 inline">
                  <input type="hidden" name="registrationId" value={r.id} />
                  <input type="hidden" name="cancel" value={r.cancelledAt ? "0" : "1"} />
                  <button className="text-xs text-blue-700 underline">{r.cancelledAt ? "İptali geri al" : "Kaydı iptal et"}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-sm text-zinc-500">Bu gönderen adresle seminer kaydı yok.</p>
      )}

      {msgs.map(({ m, by, byEmail }) => (
        <article key={m.id} className={`card space-y-2 ${m.direction === "out" ? "border-l-4 border-l-green-600" : ""}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <div>
              {m.direction === "in" ? (
                <>
                  <b>{m.fromName || m.fromEmail}</b>
                  {m.fromName && <span className="text-zinc-500"> &lt;{m.fromEmail}&gt;</span>}
                  <span className="text-zinc-500"> → {m.toEmail}</span>
                  {m.cc && <span className="text-zinc-500"> · Cc: {m.cc}</span>}
                </>
              ) : (
                <>
                  <b>Cevap: {by || byEmail || "admin"}</b>
                  <span className="text-zinc-500"> ({m.fromEmail}) → {m.toEmail}</span>
                  {m.status === "failed" && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">gönderilemedi{m.error ? `: ${m.error}` : ""}</span>}
                </>
              )}
            </div>
            <span className="whitespace-nowrap text-zinc-500">{formatInZone(m.createdAt, "Europe/Berlin")}</span>
          </div>
          {m.subject && m.subject !== subject && <div className="text-sm font-semibold">{m.subject}</div>}
          {m.htmlBody ? (
            <>
              <iframe title="E-posta" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={safeHtml(m.htmlBody)} className="h-[480px] w-full rounded-lg border border-ink/10 bg-white" />
              {m.textBody && (
                <details>
                  <summary className="cursor-pointer text-xs text-zinc-500">Düz metin (resimler biçimli görünümde gizli)</summary>
                  <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">{m.textBody}</pre>
                </details>
              )}
            </>
          ) : (
            <pre className="whitespace-pre-wrap break-words font-sans text-sm">{m.textBody || "(boş)"}</pre>
          )}
          {m.attachments.length > 0 && (
            <div className="text-xs text-zinc-500">
              📎 Ekler (iletilen kutuda): {m.attachments.map((a) => `${a.filename ?? "adsız"} (${kb(a.size)})`).join(", ")}
            </div>
          )}
          {m.direction === "in" && (m.forwardedTo || m.forwardError) && (
            <div className="text-xs text-zinc-500">
              {m.forwardedTo && <>İletildi: {m.forwardedTo}</>}
              {m.forwardError && <span className="text-red-600"> · İletme hatası: {m.forwardError}</span>}
            </div>
          )}
        </article>
      ))}

      {lastIn && <ReplyForm threadId={id} to={lastIn.replyTo || lastIn.fromEmail} from={sender.email ?? "gönderen adres yok"} />}
    </div>
  );
}
