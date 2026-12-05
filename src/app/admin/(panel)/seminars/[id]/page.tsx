import { and, desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  deleteRegistrationAction,
  duplicateSeminarAction,
  reassignRegistrationAction,
  resendEmailAction,
  updatePoolMemberAction,
} from "@/app/admin/actions";
import { CopyButton } from "@/components/CopyButton";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { getPhase, phaseBoundaries } from "@/lib/phase";
import { seminarConsultantStats, seminarDaily, seminarFunnel } from "@/lib/stats";
import { ConsultantLeaderboard, DailyRegistrations, FunnelChart, RateTile } from "@/components/admin/charts/Charts";
import { formatInZone } from "@/lib/time";

const phaseLabel = {
  before: "Kayıt açık (seminer öncesi)",
  live: "Linkler toplantıya yönleniyor",
  booking: "Linkler randevu sayfalarına yönleniyor",
  ended: "Seminer bitti",
};

export default async function SeminarDetail({ params, searchParams }: PageProps<"/admin/seminars/[id]">) {
  const { id } = await params;
  const qRaw = (await searchParams).q;
  const q = (Array.isArray(qRaw) ? qRaw[0] : qRaw)?.trim() ?? "";
  const tenant = await getTenant();
  const db = getDb();
  const [s] = await db.select().from(seminars).where(and(eq(seminars.id, id), eq(seminars.tenantId, tenant.id))).limit(1);
  if (!s) notFound();

  const [stats, daily, funnel, regs, allConsultants] = await Promise.all([
    seminarConsultantStats(db, s.id),
    seminarDaily(db, s.id, s.timezone, s.startsAt),
    seminarFunnel(db, s.id),
    db
      .select({
        r: registrations,
        consultantName: consultants.name,
        emailStatus: sql<string | null>`(select status from email_messages m where m.registration_id = ${registrations.id} order by m.created_at desc limit 1)`,
      })
      .from(registrations)
      .leftJoin(consultants, eq(consultants.id, registrations.consultantId))
      .where(
        q
          ? and(eq(registrations.seminarId, s.id), sql`(${registrations.firstName} || ' ' || ${registrations.lastName} || ' ' || ${registrations.email} || ' ' || coalesce(${registrations.phone}, '') || ' ' || coalesce(${consultants.name}, '')) ilike ${"%" + q + "%"}`)
          : eq(registrations.seminarId, s.id),
      )
      .orderBy(desc(registrations.createdAt))
      .limit(1000),
    db.select({ id: consultants.id, name: consultants.name, deletedAt: consultants.deletedAt }).from(consultants).where(eq(consultants.tenantId, tenant.id)).orderBy(consultants.name),
  ]);

  const appUrl = getEnv().APP_URL;
  const defaultLink = `${appUrl}/s/${s.slug}`;
  const phase = getPhase(s);
  const b = phaseBoundaries(s);
  const tz = s.timezone;
  const total = stats.reduce((a, x) => a + x.totalRegs, 0);
  const sum = (k: "emailsSent" | "emailsDelivered" | "emailsOpened") => stats.reduce((a, x) => a + x[k], 0);
  const leaders = stats
    .filter((c) => c.consultantId)
    .map((c) => ({ id: c.consultantId!, name: c.name ?? "", own: c.ownRegs, pool: c.poolRegs, joins: c.meetingJoins, views: c.linkViews }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{s.title}</h1>
          <p className="text-zinc-600">{formatInZone(s.startsAt, tz)} ({tz}) · {s.durationMinutes} dk</p>
          <p className="mt-1 text-sm">
            <span className={`rounded px-2 py-0.5 ${s.status === "published" ? "bg-green-100 text-green-800" : "bg-zinc-200 text-zinc-700"}`}>
              {s.status === "published" ? "Yayında" : s.status === "draft" ? "Taslak: linkler kapalı" : "Arşiv"}
            </span>
            <span className="ml-2 text-zinc-600">Şu an: {phaseLabel[phase]}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/admin/seminars/${s.id}/edit`} className="btn-secondary">Düzenle</Link>
          <a href={`/admin/seminars/${s.id}/export`} className="btn-secondary">CSV indir</a>
          <form action={duplicateSeminarAction}>
            <input type="hidden" name="seminarId" value={s.id} />
            <button className="btn-secondary">Kopyala</button>
          </form>
          <a href={`/s/${s.slug}`} target="_blank" className="btn-secondary">Sayfayı aç ↗</a>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Toplam kayıt" value={total} />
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

      <ConsultantLeaderboard rows={leaders} />

      <section className="card space-y-2 text-sm">
        <h2 className="text-lg font-semibold">Yönlendirme takvimi ({tz})</h2>
        <p>Toplantıya yönlendirme başlar: <b>{formatInZone(b.openAt, tz)}</b></p>
        <p>Randevu linklerine geçiş: <b>{formatInZone(b.bookingAt, tz)}</b></p>
        <p>Seminer biter: <b>{formatInZone(b.endAt, tz)}</b> (sonrasında danışman linkleri bir sonraki seminere, yoksa randevu linkine gider)</p>
        {!s.meetingUrl && <p className="text-amber-700">⚠ Toplantı linki girilmemiş.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Genel link (havuz)</h2>
        <p className="text-sm text-zinc-600">Bu linkten gelen kayıtlar danışmanlara otomatik ve adil dağıtılır.</p>
        <div className="flex gap-2">
          <input readOnly value={defaultLink} className="input font-mono text-sm" />
          <CopyButton value={defaultLink} />
        </div>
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
                  <td className="p-3 font-medium">{c.name ?? <span className="text-zinc-400">Atanmamış</span>}</td>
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
                      <form action={updatePoolMemberAction} className="flex items-center gap-2">
                        <input type="hidden" name="seminarId" value={s.id} />
                        <input type="hidden" name="consultantId" value={c.consultantId} />
                        <input type="checkbox" name="inPool" defaultChecked={!!c.inPool} title="Havuzdan kayıt alsın" />
                        <input name="capacity" type="number" min={0} defaultValue={c.capacity ?? ""} placeholder="limit" className="w-16 rounded border border-zinc-300 px-1 py-0.5" />
                        <button className="text-xs text-blue-700 hover:underline">Kaydet</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <h2 className="text-lg font-semibold">Kayıtlar ({regs.length}{q ? ` / arama` : ""})</h2>
          <form className="ml-auto flex gap-2">
            <input name="q" defaultValue={q} placeholder="İsim, e-posta, telefon, danışman…" className="input w-64 py-2 text-sm" />
            <button className="btn-secondary py-2 text-sm">Ara</button>
          </form>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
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
            {regs.map(({ r, emailStatus }) => (
              <tr key={r.id} className="border-t border-zinc-100">
                <td className="p-3 font-medium">{r.firstName} {r.lastName}</td>
                <td className="p-3">
                  <div>{r.email}</div>
                  {r.phone && <div className="text-zinc-500">{r.phone}</div>}
                </td>
                <td className="p-3">
                  <form action={reassignRegistrationAction} className="flex gap-1">
                    <input type="hidden" name="registrationId" value={r.id} />
                    <select name="consultantId" defaultValue={r.consultantId ?? ""} className="rounded border border-zinc-300 px-1 py-0.5">
                      <option value="">—</option>
                      {allConsultants
                        .filter((c) => !c.deletedAt || c.id === r.consultantId)
                        .map((c) => (
                          <option key={c.id} value={c.id} disabled={!!c.deletedAt}>{c.name}{c.deletedAt ? " (silindi)" : ""}</option>
                        ))}
                    </select>
                    <button className="text-xs text-blue-700 hover:underline">Ata</button>
                  </form>
                </td>
                <td className="p-3">{r.source === "pool" ? "Havuz" : r.source === "consultant_link" ? "Danışman linki" : "Admin"}</td>
                <td className="p-3 whitespace-nowrap">{formatInZone(r.createdAt, tz)}</td>
                <td className="p-3">{emailStatus ?? "—"}</td>
                <td className="p-3 whitespace-nowrap">
                  <form action={resendEmailAction} className="inline">
                    <input type="hidden" name="registrationId" value={r.id} />
                    <button className="text-xs text-blue-700 hover:underline">Maili yeniden gönder</button>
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card">
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="font-display text-4xl tabular-nums">{value.toLocaleString("tr-TR")}</div>
    </div>
  );
}
