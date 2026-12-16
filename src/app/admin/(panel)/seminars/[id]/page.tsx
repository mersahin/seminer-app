import { and, desc, eq, sql, isNull } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  bulkAssignAction,
  deleteRegistrationAction,
  reassignRegistrationAction,
  resendEmailAction,
  restoreSeminarAction,
  setRegistrationCancelledAction,
  updatePoolMemberAction,
} from "@/app/admin/actions";
import { CopyButton } from "@/components/CopyButton";
import { ClearFormDrafts } from "@/components/formDraft";
import { SelectAll } from "@/components/admin/SelectAll";
import { InlineEdit } from "@/components/admin/InlineEdit";
import { RegistrantContactEdit, RegistrantNameEdit } from "@/components/admin/RegistrantEdit";
import { SeminarDeleteButton } from "@/components/admin/SeminarDeleteDialog";
import { PERMANENT_CONFIRM_WORD } from "@/lib/seminar-delete";
import { effectiveSteps, reminderSchedule } from "@/lib/reminders";
import { getDb } from "@/db";
import { consultants, registrations, seminarConsultants, seminars } from "@/db/schema";
import { seminarReadiness, type ReadinessCheck } from "@/lib/readiness";
import { smtp2goUsage } from "@/lib/smtp2go-quota";
import { mailProvider } from "@/lib/mail-transport";
import { afterRedirectFor, afterUrlFor, getTenant } from "@/lib/data";
import { describeAfterRedirect } from "@/lib/after-redirect";
import { getEnv } from "@/lib/env";
import { getPhase, phaseBoundaries } from "@/lib/phase";
import { seminarChannels, seminarConsultantDaily, seminarConsultantStats, seminarDaily, seminarFunnel } from "@/lib/stats";
import { DailyRegistrations, FunnelChart, RateTile } from "@/components/admin/charts/Charts";
import { ConsultantPerformance, type PerformanceRow } from "@/components/admin/charts/ConsultantPerformance";
import { ChannelBreakdown } from "@/components/admin/charts/ChannelBreakdown";
import { channelLabel } from "@/lib/channel";
import { nextDayAtInZone, formatInZone } from "@/lib/time";
import { phoneSearchDigits } from "@/lib/phone";

const phaseLabel = {
  before: "Kayıt açık (seminer öncesi)",
  live: "Kayıtlılar direkt toplantıya; yeni gelenler kısa formu doldurup toplantıya",
  booking: "Linkler randevu sayfalarına yönleniyor",
  ended: "Seminer bitti, randevu süresi doldu",
};

export default async function SeminarDetail({ params, searchParams }: PageProps<"/admin/seminars/[id]">) {
  const { id } = await params;
  const qRaw = (await searchParams).q;
  const q = (Array.isArray(qRaw) ? qRaw[0] : qRaw)?.trim() ?? "";
  // Phone search independent of format: "0176 123" also finds "+49176123…".
  const qDigits = phoneSearchDigits(q);
  const f = (await searchParams).f;
  const unassignedOnly = f === "unassigned";
  const absentOnly = f === "absent";
  const cancelledOnly = f === "cancelled";
  const cRaw = (await searchParams).c;
  const cFilter = typeof cRaw === "string" && /^[0-9a-f-]{36}$/i.test(cRaw) ? cRaw : null;
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) notFound();

  const [stats, daily, funnel, regs, allConsultants, unassignedRows, waRows, consultantDaily, channels] = await Promise.all([
    seminarConsultantStats(db, s.id),
    seminarDaily(db, s.id, s.timezone, s.startsAt),
    seminarFunnel(db, s.id),
    db
      .select({
        r: registrations,
        consultantName: consultants.name,
        joined: sql<boolean>`exists (select 1 from link_clicks l where l.registration_id = ${registrations.id} and l.action = 'meeting')`,
        emailStatus: sql<string | null>`(select status from email_messages m where m.registration_id = ${registrations.id} order by m.created_at desc limit 1)`,
        inviterName: sql<string | null>`(select i.first_name || ' ' || i.last_name from registrations i where i.id = ${registrations.invitedByRegistrationId})`,
        invitedCount: sql<number>`(select count(*)::int from registrations x where x.invited_by_registration_id = ${registrations.id} and x.cancelled_at is null)`,
      })
      .from(registrations)
      .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
      .where(
        and(
          eq(registrations.seminarId, s.id),
          q
            ? qDigits
              ? sql`((${registrations.firstName} || ' ' || ${registrations.lastName} || ' ' || ${registrations.email} || ' ' || coalesce(${registrations.phone}, '') || ' ' || coalesce(${consultants.name}, '')) ilike ${"%" + q + "%"} or regexp_replace(coalesce(${registrations.phone}, ''), '[^0-9]', '', 'g') like ${"%" + qDigits + "%"})`
              : sql`(${registrations.firstName} || ' ' || ${registrations.lastName} || ' ' || ${registrations.email} || ' ' || coalesce(${registrations.phone}, '') || ' ' || coalesce(${consultants.name}, '')) ilike ${"%" + q + "%"}`
            : undefined,
          unassignedOnly ? sql`(${registrations.consultantId} is null or ${consultants.deletedAt} is not null)` : undefined,
          cFilter ? eq(registrations.consultantId, cFilter) : undefined,
          absentOnly ? sql`not exists (select 1 from link_clicks l where l.registration_id = ${registrations.id} and l.action = 'meeting') and ${registrations.cancelledAt} is null` : undefined,
          cancelledOnly ? sql`${registrations.cancelledAt} is not null` : undefined,
        ),
      )
      .orderBy(desc(registrations.createdAt))
      .limit(1000),
    db.select({ id: consultants.id, name: consultants.name, deletedAt: consultants.deletedAt }).from(consultants).where(eq(consultants.tenantId, tenant.id)).orderBy(consultants.name),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(registrations)
      .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
      .where(and(eq(registrations.seminarId, s.id), sql`(${registrations.consultantId} is null or ${consultants.deletedAt} is not null)`)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(registrations)
      .where(and(eq(registrations.seminarId, s.id), eq(registrations.whatsappConsent, true), isNull(registrations.cancelledAt))),
    seminarConsultantDaily(db, s.id, s.timezone, s.startsAt),
    seminarChannels(db, s.id),
  ]);
  const unassignedCount = Number(unassignedRows[0]?.n ?? 0);
  const waCount = Number(waRows[0]?.n ?? 0);
  const manual = s.distributionMode === "manual";
  const activeConsultants = allConsultants.filter((c) => !c.deletedAt);

  const appUrl = getEnv().APP_URL;
  const defaultLink = `${appUrl}/s/${s.slug}`;
  const phase = getPhase(s);
  const b = phaseBoundaries(s);
  const tz = s.timezone;
  const total = stats.reduce((a, x) => a + x.totalRegs, 0);
  const sum = (k: "emailsSent" | "emailsDelivered" | "emailsOpened") => stats.reduce((a, x) => a + x[k], 0);
  const leaders: PerformanceRow[] = stats
    .filter((c) => c.consultantId)
    .map((c) => ({
      id: c.consultantId!,
      name: c.name ?? "",
      own: c.ownRegs,
      pool: c.poolRegs,
      joins: c.meetingJoins,
      clicks: c.linkViews,
      channels: channels
        .filter((x) => x.consultantId === c.consultantId && x.channel != null)
        .sort((a, b) => b.clicks - a.clicks || b.regs - a.regs)
        .map((x) => ({ label: channelLabel(x.channel), clicks: x.clicks, regs: x.regs })),
    }));

  // Seminar-day readiness. Run after the Promise.all above (Workers hang with >5 concurrent queries).
  let readiness: ReadinessCheck[] = [];
  if (s.status === "published" || s.status === "draft") {
    const now = new Date();
    if (b.endAt > now) {
      const env = getEnv();
      const scRows = await db
        .select({ name: consultants.name, bookingUrl: consultants.bookingUrl, email: consultants.email })
        .from(seminarConsultants)
        .innerJoin(consultants, eq(consultants.id, seminarConsultants.consultantId))
        .where(and(eq(seminarConsultants.seminarId, s.id), isNull(consultants.deletedAt)))
        .orderBy(consultants.name);
      const [probRow] = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from registrations r
        where r.seminar_id = ${s.id} and r.cancelled_at is null
          and (select m.status from email_messages m where m.registration_id = r.id order by m.created_at desc limit 1)
              in ('failed','hard_bounce','soft_bounce','blocked','invalid_email','spam','error')`);
      const smtp2goOn = Boolean(env.SMTP2GO_API_KEY) && mailProvider(env) === "smtp2go";
      const usage = smtp2goOn ? await smtp2goUsage(db, now, env) : { day: 0, month: 0, dailyLimit: 0, monthlyLimit: 0 };
      const steps = reminderSchedule(s.startsAt, effectiveSteps(tenant.reminderSteps, s.reminderSteps)).filter((r) => r.at > now).length;
      const perReg =
        steps +
        (b.openAt > now ? 1 : 0) +
        (s.waitingEmailAfterMin != null && s.startsAt.getTime() + s.waitingEmailAfterMin * 60_000 > now.getTime() ? 1 : 0) +
        (s.missedEmailEnabled ? 1 : 0);
      readiness = seminarReadiness({
        seminarId: s.id,
        status: s.status,
        meetingUrl: s.meetingUrl,
        startsAt: s.startsAt,
        endAt: b.endAt,
        defaultBookingUrl: s.defaultBookingUrl || tenant.defaultBookingUrl || null,
        poolFallbackUrl: s.poolFallbackUrl,
        hasAfterRedirect: Boolean(afterRedirectFor(tenant, s) || afterUrlFor(tenant, s)),
        consultants: scRows,
        activeRegistrations: total,
        unassigned: unassignedCount,
        manualDistribution: manual,
        emailProblems: Number(probRow?.n ?? 0),
        emailsPerRegistrantLeft: perReg,
        smtp2go: { configured: smtp2goOn, ...usage },
        turnstileConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET),
        now,
      });
    }
  }

  const savedRaw = (await searchParams).saved;
  const savedDraft = typeof savedRaw === "string" && savedRaw.startsWith("seminar:") ? savedRaw : null;
  const restored = (await searchParams).restored === "1";
  const deleted = s.status === "deleted";
  const totalClicks = funnel.clicks ?? 0;

  return (
    <div className="space-y-8">
      {savedDraft && <ClearFormDrafts keys={[savedDraft]} />}
      {restored && <div className="rounded-lg bg-green-50 p-3 text-sm text-green-800">Seminer geri alındı ({s.status === "published" ? "yayında" : s.status === "archived" ? "arşivde" : "taslak"}).</div>}
      {deleted && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <span>Bu seminer silindi (Silinenler): linkleri kapalı, hatırlatma gitmez, listede görünmez. Kayıtlar duruyor.</span>
          <form action={restoreSeminarAction}>
            <input type="hidden" name="id" value={s.id} />
            <button className="btn-secondary py-1 text-sm">Geri al</button>
          </form>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{s.title}</h1>
          <p className="text-zinc-600">{formatInZone(s.startsAt, tz)} ({tz}) · {s.durationMinutes} dk</p>
          <p className="mt-1 text-sm">
            <span className={`rounded px-2 py-0.5 ${s.status === "published" ? "bg-green-100 text-green-800" : "bg-zinc-200 text-zinc-700"}`}>
              {s.status === "published" ? "Yayında" : s.status === "draft" ? "Taslak: linkler kapalı" : deleted ? "Silindi: linkler kapalı" : "Arşiv"}
            </span>
            <span className="ml-2 text-zinc-600">Şu an: {phaseLabel[phase]}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/seminars/${s.id}/edit`} className="btn-secondary">Düzenle</Link>
          <a href={`/admin/seminars/${s.id}/export`} className="btn-secondary">CSV indir</a>
          <Link href={`/admin/seminars/${s.id}/whatsapp`} className="btn-secondary">WhatsApp listesi ({waCount})</Link>
          <Link href={`/admin/seminars/${s.id}/emails`} className="btn-secondary">E-postalar{Object.keys(s.emailTemplates ?? {}).length ? ` (${Object.keys(s.emailTemplates).length} özel)` : ""}</Link>
          <Link href={`/admin/seminars/new?from=${s.id}`} className="btn-secondary" title="Bu seminerin tüm ayarlarıyla yeni seminer formu açılır">
            Kopyala (şablon)
          </Link>
          <a href={`/s/${s.slug}`} target="_blank" className="btn-secondary">Sayfayı aç ↗</a>
          <SeminarDeleteButton
            confirmWord={PERMANENT_CONFIRM_WORD}
            seminar={{ id: s.id, title: s.title, status: s.status, regs: total, clicks: totalClicks }}
            className="btn-secondary text-red-700"
          />
        </div>
      </div>

      {readiness.length > 0 && <ReadinessCard checks={readiness} />}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Toplam kayıt" value={total} note={funnel.cancelled ? `+ ${funnel.cancelled} iptal (sayılmadı)` : undefined} />
        <Stat label="Danışman linkinden" value={stats.reduce((a, x) => a + x.ownRegs, 0)} />
        <Stat label="Havuzdan dağıtılan" value={stats.reduce((a, x) => a + x.poolRegs, 0)} />
        <Stat label="Toplantıya katılan" value={funnel.joined} />
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <RateTile label="Katılım oranı" value={funnel.joined} of={total} note="Toplantıya giren kişi / kayıt" />
        <RateTile label="E-posta teslim" value={sum("emailsDelivered")} of={sum("emailsSent")} note="Teslim edilen / gönderilen e-posta" />
        <RateTile label="E-posta açılma" value={sum("emailsOpened")} of={sum("emailsDelivered")} note="Açılan / teslim edilen (yalnızca izin verenlerde ölçülür)" />
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3"><DailyRegistrations data={daily} title="Günlük kayıtlar" /></div>
        <div className="lg:col-span-2"><FunnelChart f={funnel} /></div>
      </div>

      <ConsultantPerformance rows={leaders} series={consultantDaily.series} />

      <ChannelBreakdown rows={channels} />

      <section className="card space-y-2 text-sm">
        <h2 className="text-lg font-semibold">Yönlendirme takvimi ({tz})</h2>
        <p>Toplantıya yönlendirme başlar: <b>{formatInZone(b.openAt, tz)}</b></p>
        <p>Randevu linklerine geçiş: <b>{formatInZone(b.bookingAt, tz)}</b></p>
        <p>Seminer biter: <b>{formatInZone(b.endAt, tz)}</b> (linkler randevu linklerine gitmeye devam eder)</p>
        <p>
          Randevu yönlendirmesi biter: <b>{formatInZone(b.afterAt, tz)}</b>{" "}
          {describeAfterRedirect(afterRedirectFor(tenant, s)) ? (
            <>(sonrasında tüm linkler 4. kademeye gider: <span className="break-all">{describeAfterRedirect(afterRedirectFor(tenant, s))}</span>{s.afterRedirect ? "" : ", Ayarlar'daki genel değer"})</>
          ) : afterUrlFor(tenant, s) ? (
            <>(sonrasında tüm linkler WhatsApp kanalına gider: <span className="break-all">{afterUrlFor(tenant, s)}</span>)</>
          ) : (
            <span className="text-amber-700">(WhatsApp kanalı girilmemiş: danışman linkleri bir sonraki seminere, yoksa randevu linkine gider)</span>
          )}
        </p>
        {!s.meetingUrl && <p className="text-amber-700">⚠ Toplantı linki girilmemiş.</p>}
      </section>

      <section className="card space-y-2 text-sm">
        <h2 className="text-lg font-semibold">E-posta serisi</h2>
        <p className="text-ink-soft">Kayıtta onay e-postası (takvim dosyası{s.whatsappChannelUrl ? " ve WhatsApp kanal linki" : ""} ile), ardından:</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {reminderSchedule(s.startsAt, effectiveSteps(tenant.reminderSteps, s.reminderSteps)).map((r) => (
            <li key={r.kind}>
              <b>{r.label}</b>: {formatInZone(r.at, tz)}
            </li>
          ))}
          <li><b>Başlarken</b>: {formatInZone(b.openAt, tz)} (&quot;Şimdi katıl&quot;)</li>
          {s.waitingEmailAfterMin != null && (
            <li><b>Sizi bekliyoruz</b> (katılmayanlara): {formatInZone(new Date(s.startsAt.getTime() + s.waitingEmailAfterMin * 60_000), tz)}</li>
          )}
          {s.missedEmailEnabled && (
            <li>
              <b>Sizi göremedik</b> (katılmayanlara, randevu linkiyle):{" "}
              {formatInZone(s.missedEmailNextDayAt ? new Date(Math.max(b.endAt.getTime(), nextDayAtInZone(s.startsAt, s.missedEmailNextDayAt, s.timezone).getTime())) : b.endAt, tz)}
            </li>
          )}
        </ul>
        <p className="text-sm"><Link href={`/admin/seminars/${s.id}/emails`} className="underline">Bu seminerin e-posta metinlerini düzenle →</Link></p>
        <p className="text-xs text-zinc-500">Bir hatırlatma zamanından sonra kayıt olanlar o hatırlatmayı almaz (onay e-postası yeterli). Brevo anahtarı yoksa e-postalar gönderilmez, &quot;skipped&quot; görünür.</p>
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">Genel link (havuz)</h2>
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${manual ? "bg-gold/20 text-ink" : "bg-sage/20 text-ink"}`}>{manual ? "Manuel dağıtım" : "Otomatik dağıtım"}</span>
        </div>
        <p className="text-sm text-zinc-600">
          {manual
            ? "Bu linkten gelen kayıtlar atanmamış kalır. Aşağıdaki listede seçip istediğin danışmana toplu ata."
            : "Bu linkten gelen kayıtlar danışmanlara otomatik ve adil dağıtılır."}{" "}
          Danışmanı olmayanlar randevu aşamasında {s.poolFallbackUrl ? <>şuraya yönlenir: <code className="text-xs">{s.poolFallbackUrl}</code></> : "varsayılan randevu linkine yönlenir."}{" "}
          <Link href={`/admin/seminars/${s.id}/edit`} className="text-blue-700 hover:underline">Değiştir</Link>
        </p>
        <div className="flex gap-2">
          <input readOnly value={defaultLink} className="input font-mono text-sm" />
          <CopyButton value={defaultLink} />
        </div>
        {unassignedCount > 0 && (
          <p className="text-sm">
            <span className="font-semibold text-amber-700">{unassignedCount} kayıt atanmamış.</span>{" "}
            <Link href={`/admin/seminars/${s.id}?f=unassigned#kayitlar`} className="text-blue-700 hover:underline">Atanmamışları göster ve ata</Link>
          </p>
        )}
      </section>

      <section className="card overflow-x-auto p-0">
        <h2 className="p-4 text-lg font-semibold">Danışmanlar ve linkleri</h2>
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Danışman</th>
              <th className="p-3">Kişisel davet linki</th>
              <th className="p-3 text-right" title="Danışman linkinin açılma sayısı">Link açılma</th>
              <th className="p-3 text-right">Kendi kaydı</th>
              <th className="p-3 text-right">Havuzdan</th>
              <th className="p-3 text-right">Toplam</th>
              <th className="p-3 text-right">Toplantı</th>
              <th className="p-3 text-right" title="Toplantıya giren / kayıt">Katılım</th>
              <th className="p-3 text-right">Randevu tıklama</th>
              <th className="p-3 text-right" title="gönderildi / teslim / açıldı">E-posta</th>
              <th className="p-3">Havuz</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((c) => {
              const link = c.code && !c.deleted ? `${appUrl}/s/${s.slug}/${c.code}` : null;
              return (
                <tr key={c.consultantId ?? "none"} className="border-t border-zinc-100 align-middle">
                  <td className="p-3 font-medium">
                    {c.consultantId ? (
                      <Link href={`/admin/consultants/${c.consultantId}?s=${s.id}#kayitlar`} className="text-blue-700 hover:underline" title="Danışman sayfasında bu seminerden gelenler">{c.name}</Link>
                    ) : (
                      <span className="text-zinc-400">Atanmamış</span>
                    )}
                    {c.consultantId && c.totalRegs > 0 && (
                      <Link href={`/admin/seminars/${s.id}?c=${c.consultantId}#kayitlar`} className="ml-2 text-xs text-ink-soft hover:underline" title="Aşağıdaki listeyi bu danışmana göre filtrele">kayıtlar ↓</Link>
                    )}
                  </td>
                  <td className="p-3">
                    {link && (
                      <div className="flex items-center gap-2">
                        <code className="max-w-[260px] truncate text-xs">{link}</code>
                        <CopyButton value={link} className="rounded border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100" />
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-right">{c.linkViews}</td>
                  <td className="p-3 text-right">{c.ownRegs}</td>
                  <td className="p-3 text-right">{c.poolRegs}</td>
                  <td className="p-3 text-right font-semibold">{c.totalRegs}</td>
                  <td className="p-3 text-right">{c.meetingJoins}</td>
                  <td className="p-3 text-right">{c.totalRegs ? `${Math.round((100 * c.meetingJoins) / c.totalRegs)}%` : "–"}</td>
                  <td className="p-3 text-right">{c.bookingClicks}</td>
                  <td className="p-3 text-right whitespace-nowrap">{c.emailsSent} / {c.emailsDelivered} / {c.emailsOpened}</td>
                  <td className="p-3">
                    {c.consultantId && !c.deleted && (
                      <InlineEdit
                        action={updatePoolMemberAction}
                        editLabel="Havuz ayarını değiştir"
                        display={
                          c.inPool ? (
                            <span className="whitespace-nowrap">Havuzda{c.capacity != null && <span className="text-zinc-500"> · en fazla {c.capacity}</span>}</span>
                          ) : (
                            <span className="text-zinc-400">Havuz dışı</span>
                          )
                        }
                      >
                        <input type="hidden" name="seminarId" value={s.id} />
                        <input type="hidden" name="consultantId" value={c.consultantId} />
                        <label className="flex items-center gap-1 whitespace-nowrap text-xs">
                          <input type="checkbox" name="inPool" defaultChecked={!!c.inPool} /> Havuzdan alsın
                        </label>
                        <input name="capacity" type="number" min={0} defaultValue={c.capacity ?? ""} placeholder="limit" aria-label="Havuzdan en fazla kayıt (boş = sınırsız)" title="Havuzdan en fazla kayıt (boş = sınırsız)" className="h-7 w-16 rounded border border-zinc-300 px-1" />
                      </InlineEdit>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto p-0">
        <div id="kayitlar" className="flex flex-wrap items-center gap-3 p-4">
          <h2 className="text-lg font-semibold">Kayıtlar ({regs.length}{q || f || cFilter ? ` / filtre` : ""})</h2>
          {cFilter && (
            <span className="rounded bg-sand px-2 py-1 text-sm">
              Danışman: <b>{allConsultants.find((x) => x.id === cFilter)?.name ?? "?"}</b>{" "}
              <Link href={`/admin/seminars/${s.id}${f && typeof f === "string" ? `?f=${f}` : ""}#kayitlar`} className="ml-1 text-blue-700 hover:underline">× kaldır</Link>
            </span>
          )}
          <div className="flex gap-1 text-sm">
            <Link href={`/admin/seminars/${s.id}#kayitlar`} className={`rounded px-2 py-1 ${!unassignedOnly && !absentOnly && !cancelledOnly ? "bg-ink text-cream" : "hover:bg-zinc-100"}`}>Tümü</Link>
            <Link href={`/admin/seminars/${s.id}?f=unassigned#kayitlar`} className={`rounded px-2 py-1 ${unassignedOnly ? "bg-ink text-cream" : "hover:bg-zinc-100"}`}>Atanmamış ({unassignedCount})</Link>
            {(funnel.cancelled ?? 0) > 0 && (
              <Link href={`/admin/seminars/${s.id}?f=cancelled#kayitlar`} className={`rounded px-2 py-1 ${cancelledOnly ? "bg-ink text-cream" : "hover:bg-zinc-100"}`}>İptal edenler ({funnel.cancelled})</Link>
            )}
            {phase !== "before" && (
              <Link href={`/admin/seminars/${s.id}?f=absent#kayitlar`} className={`rounded px-2 py-1 ${absentOnly ? "bg-ink text-cream" : "hover:bg-zinc-100"}`}>Katılmayanlar</Link>
            )}
          </div>
          <form className="ml-auto flex gap-2">
            {f && typeof f === "string" && <input type="hidden" name="f" value={f} />}
            {cFilter && <input type="hidden" name="c" value={cFilter} />}
            <input name="q" defaultValue={q} placeholder="İsim, e-posta, telefon, danışman…" className="input w-64 py-2 text-sm" />
            <button className="btn-secondary py-2 text-sm">Ara</button>
          </form>
        </div>
        <form id="bulk-assign" action={bulkAssignAction} className="flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-sand/40 px-4 py-3 text-sm">
          <input type="hidden" name="seminarId" value={s.id} />
          <span className="font-medium">Seçilenleri ata:</span>
          <select name="consultantId" required defaultValue="" className="rounded border border-zinc-300 px-2 py-1">
            <option value="" disabled>Danışman seç…</option>
            {activeConsultants.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            <option value="none">— Atamayı kaldır (havuza geri)</option>
          </select>
          <button className="btn py-1.5 text-sm">Ata</button>
          <span className="text-xs text-ink-soft">Soldaki kutularla seç. Atanan kişinin randevu yönlendirmesi o danışmanın linkine gider.</span>
        </form>
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="w-8 p-3"><SelectAll form="bulk-assign" /></th>
              <th className="p-3">Ad Soyad</th>
              <th className="p-3">İletişim</th>
              <th className="p-3">Danışman</th>
              <th className="p-3">Kaynak</th>
              <th className="p-3">Tarih</th>
              <th className="p-3">E-posta</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {regs.map(({ r, joined, emailStatus, inviterName, invitedCount }) => (
              <tr key={r.id} className={`border-t border-zinc-100 ${r.cancelledAt ? "bg-zinc-50 text-zinc-500" : ""}`} data-registration={r.id}>
                <td className="p-3"><input type="checkbox" name="ids" value={r.id} form="bulk-assign" aria-label={`${r.firstName} ${r.lastName} seç`} /></td>
                <td className="p-3 font-medium">
                  <RegistrantNameEdit r={r} />
                  {joined && <span className="ml-1 rounded bg-sage/20 px-1 text-[10px] font-semibold text-ink" title="Toplantıya girdi">katıldı</span>}
                  {r.cancelledAt && (
                    <span
                      className="ml-1 rounded bg-red-100 px-1 text-[10px] font-semibold text-red-800"
                      title={`${r.cancelSource === "calendar" ? "Takvim davetini reddetti" : "Admin iptal etti"} · ${formatInZone(r.cancelledAt, tz)} · hatırlatma gitmez, istatistikte sayılmaz`}
                    >
                      iptal{r.cancelSource === "calendar" ? " (takvim)" : ""}
                    </span>
                  )}
                </td>
                <td className="p-3">
                  <RegistrantContactEdit r={r} />
                </td>
                <td className="p-3">
                  {(() => {
                    const cur = r.consultantId ? allConsultants.find((c) => c.id === r.consultantId) : undefined;
                    return (
                      <InlineEdit
                        action={reassignRegistrationAction}
                        editLabel="Danışmanı değiştir"
                        display={
                          cur ? (
                            <span>{cur.name}{cur.deletedAt && <span className="text-zinc-400"> (silindi)</span>}</span>
                          ) : (
                            <span className="text-amber-700">Atanmamış</span>
                          )
                        }
                      >
                        <input type="hidden" name="registrationId" value={r.id} />
                        <select name="consultantId" defaultValue={r.consultantId ?? ""} aria-label="Danışman" className="h-7 rounded border border-zinc-300 px-1 text-sm">
                          <option value="">— Atanmamış (havuz)</option>
                          {allConsultants
                            .filter((c) => !c.deletedAt || c.id === r.consultantId)
                            .map((c) => (
                              <option key={c.id} value={c.id} disabled={!!c.deletedAt}>{c.name}{c.deletedAt ? " (silindi)" : ""}</option>
                            ))}
                        </select>
                      </InlineEdit>
                    );
                  })()}
                </td>
                <td className="p-3">
                  {r.invitedByRegistrationId ? "Davet linki" : r.source === "pool" ? "Havuz" : r.source === "consultant_link" ? "Danışman linki" : "Admin"}
                  {r.invitedByRegistrationId && r.source === "pool" && <span className="text-zinc-500"> (havuz)</span>}
                  {r.invitedByRegistrationId && (
                    <a href={`/admin/leads/${r.invitedByRegistrationId}`} className="block text-xs text-blue-700 hover:underline" data-testid="invited-by">
                      Davet eden: {inviterName ?? "silinmiş kayıt"}
                    </a>
                  )}
                  {Number(invitedCount) > 0 && (
                    <span className="block text-xs text-zinc-500" data-testid="invited-count" title="Bu kişinin davet linkiyle kayıt olanlar (iptaller hariç)">
                      {invitedCount} kişi davet etti
                    </span>
                  )}
                </td>
                <td className="p-3 whitespace-nowrap">{formatInZone(r.createdAt, tz)}</td>
                <td className="p-3">{emailStatus ?? "—"}</td>
                <td className="p-3 whitespace-nowrap">
                  <form action={resendEmailAction} className="inline">
                    <input type="hidden" name="registrationId" value={r.id} />
                    <button className="text-xs text-blue-700 hover:underline">Maili yeniden gönder</button>
                  </form>
                  <form action={setRegistrationCancelledAction} className="ml-3 inline">
                    <input type="hidden" name="registrationId" value={r.id} />
                    <input type="hidden" name="cancel" value={r.cancelledAt ? "0" : "1"} />
                    <button className="text-xs text-zinc-700 hover:underline" title={r.cancelledAt ? "Kaydı tekrar aktif yap" : "Kaydı iptal et: hatırlatma gitmez, istatistikte sayılmaz, geri alınabilir"}>
                      {r.cancelledAt ? "İptali geri al" : "İptal et"}
                    </button>
                  </form>
                  <form action={deleteRegistrationAction} className="ml-3 inline">
                    <input type="hidden" name="registrationId" value={r.id} />
                    <button className="text-xs text-red-600 hover:underline" title="DSGVO silme talebi">Sil</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="card">
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="font-display text-4xl tabular-nums">{value.toLocaleString("tr-TR")}</div>
      {note && <div className="text-xs text-ink-soft">{note}</div>}
    </div>
  );
}

function ReadinessCard({ checks }: { checks: ReadinessCheck[] }) {
  const errors = checks.filter((c) => c.level === "error").length;
  const warns = checks.filter((c) => c.level === "warn").length;
  const order = { error: 0, warn: 1, ok: 2 } as const;
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);
  const icon = { error: "✕", warn: "!", ok: "✓" } as const;
  const tone = { error: "bg-red-100 text-red-800", warn: "bg-amber-100 text-amber-800", ok: "bg-green-100 text-green-800" } as const;
  return (
    <section id="hazirlik" className={`card space-y-3 ${errors ? "border-red-300" : warns ? "border-amber-300" : "border-green-300"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Seminer hazırlık kontrolü</h2>
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${errors ? tone.error : warns ? tone.warn : tone.ok}`}>
          {errors ? `${errors} sorun` : warns ? `${warns} uyarı` : "Her şey hazır"}
          {errors && warns ? ` · ${warns} uyarı` : ""}
        </span>
      </div>
      <ul className="space-y-2 text-sm">
        {sorted.map((c) => (
          <li key={c.key} className="flex gap-2">
            <span aria-hidden className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${tone[c.level]}`}>{icon[c.level]}</span>
            <div className="min-w-0">
              <div className={c.level === "ok" ? "text-ink-soft" : "font-medium"}>
                {c.title}
                {c.href && c.level !== "ok" && (
                  <Link href={c.href} className="ml-2 whitespace-nowrap text-blue-700 hover:underline">Düzelt →</Link>
                )}
              </div>
              {c.detail && c.level !== "ok" && <div className="text-xs text-ink-soft">{c.detail}</div>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
