import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { getLead, type LeadEvent, type LeadRegistration } from "@/lib/leads";
import { kindLabel, statusLabel } from "@/lib/email-log";
import { effectiveSteps, type ReminderStep } from "@/lib/reminders";
import { formatPhone } from "@/lib/phone";
import { RegistrantContactEdit, RegistrantNameEdit } from "@/components/admin/RegistrantEdit";
import { ConsentBadges, SourceBadge } from "@/components/admin/LeadBadges";
import { LeadFollowupCard } from "@/components/admin/LeadFollowupCard";
import { berlinToday, followupStatusLabel, getFollowup, isFollowupStatus } from "@/lib/lead-followup";

export const metadata = { title: "Lead" };

const TZ = "Europe/Berlin";
const when = (d: Date) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
const day = (d: Date) => new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

const CLICK: Record<string, string> = {
  meeting: "Toplantıya girdi",
  booking: "Randevu linkine tıkladı",
  info: "Kişisel linkini açtı (geri sayım / bilgi)",
  form: "Kayıt sayfasını açtı",
  quick_form: "Hızlı kayıt sayfasını açtı",
  channel: "WhatsApp kanalına yönlendirildi",
  next_seminar: "Sonraki seminere yönlendirildi",
  after_redirect: "Seminer sonrası WhatsApp'a (büroya) yönlendirildi",
};
const AUDIT: Record<string, string> = {
  "registration.update": "Bilgileri admin tarafından düzenlendi",
  "registration.reassign": "Başka danışmana atandı",
  "registration.bulk_assign": "Danışmana atandı",
  "registration.cancel": "Kaydı iptal edildi",
  "registration.restore": "İptal geri alındı",
  "registration.duplicate": "Aynı seminere tekrar kaydolmayı denedi",
  "email.preferences": "E-posta tercihlerini değiştirdi",
  "booking.created": "Calendly'de randevu aldı",
  "lead.note": "Ekipten not eklendi",
  "lead.followup": "Takip durumu güncellendi",
  "booking.canceled": "Calendly randevusunu iptal etti",
  "booking.rescheduled": "Calendly randevusunu başka saate aldı",
};
const UNSUB: Record<string, string> = { reminders: "hatırlatmalar", followup: "seminer sonrası e-postalar", updates: "haberler / iletişim", all: "tüm e-postalar" };

/**
 * Lead page: the person behind one registration, with every registration of the same address and a
 * merged timeline (registrations, personal-link activity, e-mails, cancellations, admin edits, inbox).
 */
export default async function LeadPage({ params }: PageProps<"/admin/leads/[id]">) {
  const { id } = await params;
  const tenant = await getTenant();
  const lead = await getLead(getDb(), tenant.id, id);
  if (!lead || lead.registrations.length === 0) notFound();
  const { followup, notes } = await getFollowup(getDb(), tenant.id, lead.emailNormalized);
  const regs = lead.registrations;
  const latest = regs[regs.length - 1];
  const first = regs[0];
  const steps = effectiveSteps(tenant.reminderSteps);
  const regById = new Map(regs.map((r) => [r.id, r]));
  const names = [...new Set(regs.map((r) => `${r.firstName} ${r.lastName}`))];
  const emails = [...new Set(regs.map((r) => r.email))];
  const phones = [...new Set(regs.map((r) => r.phone).filter((p): p is string => !!p))];
  const joined = regs.filter((r) => r.joinedAt).length;
  const booked = regs.filter((r) => r.bookedAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{latest.firstName} {latest.lastName}</h1>
        <Link href="/admin/leads" className="ml-auto text-sm text-blue-700 hover:underline">← Leadler</Link>
      </div>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card space-y-1 text-sm">
          <h2 className="mb-1 font-semibold">İletişim</h2>
          <div className="[overflow-wrap:anywhere]">{latest.email}</div>
          <div>{latest.phone ? formatPhone(latest.phone) : <span className="text-zinc-400">telefon yok</span>}</div>
          {names.length > 1 && <div className="text-xs text-zinc-500">Kullandığı diğer isimler: {names.slice(0, -1).join(", ")}</div>}
          {emails.length > 1 && <div className="text-xs text-zinc-500">Yazım farkları: {emails.join(", ")}</div>}
          {phones.length > 1 && <div className="text-xs text-zinc-500">Diğer telefonlar: {phones.filter((p) => p !== latest.phone).map(formatPhone).join(", ")}</div>}
          {latest.timezone && <div className="text-xs text-zinc-500">Saat dilimi: {latest.timezone}</div>}
          <div className="pt-1 text-xs text-ink-soft">Düzeltmek için aşağıda ilgili kayıttaki kalemi kullan.</div>
        </div>

        <div className="card space-y-2 text-sm">
          <h2 className="font-semibold">İzinler (DSGVO)</h2>
          <ConsentBadges contact={latest.contactConsent} email={latest.marketingConsent} whatsapp={latest.whatsappConsent} unsubscribed={lead.unsubscribed} />
          <div className="text-xs text-ink-soft">
            En son kaydındaki tercih ({day(latest.createdAt)}). Gizlilik onayı: {when(latest.consentPrivacyAt)}, sürüm {latest.consentVersion}.
          </div>
          {lead.unsubscribed.length > 0 && (
            <div className="text-xs text-red-800">
              Çıktığı e-postalar: {lead.unsubscribed.map((u) => UNSUB[u] ?? u).join(", ")}
              {lead.unsubscribedAt ? ` (${when(lead.unsubscribedAt)})` : ""}
            </div>
          )}
          {!latest.contactConsent && (
            <div className="rounded bg-amber-50 p-2 text-xs text-amber-900">İletişim izni yok: yeni programlar için bu kişiye ulaşma. Sadece kaydolduğu seminerle ilgili e-postalar gider.</div>
          )}
        </div>

        <div className="card space-y-1 text-sm">
          <h2 className="mb-1 font-semibold">Özet</h2>
          <div>İlk kayıt: <b>{day(first.createdAt)}</b> · {first.seminarTitle}</div>
          <div className="flex flex-wrap items-center gap-1">İlk geliş: <SourceBadge source={first.source} consultant={first.consultantName} /></div>
          <div>{regs.length} seminere kayıt · {joined} toplantıya girdi · {booked} randevu tıklaması</div>
          {regs.some((r) => r.cancelledAt) && <div className="text-red-800">{regs.filter((r) => r.cancelledAt).length} kayıt iptal</div>}
        </div>
      </section>

      <LeadFollowupCard
        registrationId={id}
        status={followup.status}
        followUpOn={followup.followUpOn}
        today={berlinToday()}
        notes={notes.map((n) => ({ id: n.id, body: n.body, author: n.author, when: when(n.createdAt) }))}
      />

      {lead.samePhone.length > 0 && (
        <section className="card border border-amber-200 text-sm" data-testid="lead-same-phone">
          <div className="font-semibold">Aynı telefonla başka e-posta adresinden kayıt var</div>
          <div className="text-ink-soft">Aynı kişi olabilir (veya aile üyesi):</div>
          <ul className="mt-1 list-disc pl-5">
            {lead.samePhone.map((p) => (
              <li key={p.id}><Link href={`/admin/leads/${p.id}`} className="text-blue-700 hover:underline">{p.name}</Link> · {p.email}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="card overflow-x-auto p-0">
        <h2 className="p-4 text-lg font-semibold">Seminerler ({regs.length})</h2>
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Seminer</th>
              <th className="p-3">Nasıl geldi / danışman</th>
              <th className="p-3">Kayıt</th>
              <th className="p-3">Toplantı</th>
              <th className="p-3">Randevu tık.</th>
              <th className="p-3">Bu kayıttaki bilgiler</th>
            </tr>
          </thead>
          <tbody>
            {[...regs].reverse().map((r) => (
              <tr key={r.id} className={`border-t border-zinc-100 align-top ${r.cancelledAt ? "bg-zinc-50 text-zinc-500" : ""}`} data-testid="lead-registration">
                <td className="p-3">
                  <Link href={`/admin/seminars/${r.seminarId}#kayitlar`} className="font-medium text-blue-700 hover:underline">{r.seminarTitle}</Link>
                  <div className="text-xs text-zinc-500">
                    {day(r.seminarStartsAt)}
                    {r.seminarStatus === "deleted" ? " · silinen seminer" : r.seminarStatus === "draft" ? " · taslak" : r.seminarStatus === "archived" ? " · arşiv" : ""}
                  </div>
                  {r.cancelledAt && (
                    <span className="mt-1 inline-block rounded bg-red-100 px-1 text-[10px] font-semibold text-red-800">
                      iptal {r.cancelSource === "calendar" ? "(takvim)" : "(admin)"} · {day(r.cancelledAt)}
                    </span>
                  )}
                </td>
                <td className="p-3">
                  <SourceBadge source={r.source} consultant={r.consultantName} />
                  {r.consultantId && (
                    <div className="mt-1 text-xs">
                      <Link href={`/admin/consultants/${r.consultantId}`} className="text-blue-700 hover:underline">{r.consultantName}{r.consultantDeleted ? " (silindi)" : ""} →</Link>
                    </div>
                  )}
                  {!r.consultantId && r.source !== "consultant_link" && <div className="mt-1 text-xs text-zinc-500">danışman atanmadı</div>}
                  {r.invitedBy && (
                    <div className="mt-1 text-xs" data-testid="lead-invited-by">
                      Davet eden: <Link href={`/admin/leads/${r.invitedBy.id}`} className="text-blue-700 hover:underline">{r.invitedBy.name}</Link>
                    </div>
                  )}
                  {r.invitees.length > 0 && (
                    <div className="mt-1 text-xs" data-testid="lead-invitees">
                      Davet ettikleri ({r.invitees.length}):{" "}
                      {r.invitees.map((x, i) => (
                        <span key={x.id}>
                          {i > 0 && ", "}
                          <Link href={`/admin/leads/${x.id}`} className={`hover:underline ${x.cancelled ? "text-zinc-400 line-through" : "text-blue-700"}`}>{x.name}</Link>
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="p-3 whitespace-nowrap">{when(r.createdAt)}</td>
                <td className="p-3 whitespace-nowrap">{r.joinedAt ? <span className="text-green-800">✓ {when(r.joinedAt)}</span> : <span className="text-zinc-400">—</span>}</td>
                <td className="p-3 whitespace-nowrap">
                  {r.bookedAt ? <span className="text-green-800">✓ {when(r.bookedAt)}</span> : <span className="text-zinc-400">—</span>}
                  {r.appointmentBookedAt && (
                    <div className={`mt-1 text-xs ${r.appointmentCancelledAt ? "text-red-800" : "font-semibold text-green-800"}`} data-testid="lead-appointment">
                      {r.appointmentCancelledAt ? "Randevu iptal" : "Randevu alındı"}
                      {r.appointmentStartsAt ? `: ${when(r.appointmentStartsAt)}` : ""}
                    </div>
                  )}
                </td>
                <td className="p-3">
                  <div className="font-medium"><RegistrantNameEdit r={r} /></div>
                  <RegistrantContactEdit r={r} />
                  <div className="mt-1"><ConsentBadges contact={r.contactConsent} email={r.marketingConsent} whatsapp={r.whatsappConsent} unsubscribed={[]} /></div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2 className="mb-3 text-lg font-semibold">Zaman çizelgesi</h2>
        <ol className="space-y-2 border-l-2 border-zinc-200 pl-4 text-sm" data-testid="lead-timeline">
          {lead.events.map((e, i) => (
            <li key={i} className="relative">
              <span className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ${dot(e)}`} />
              <span className="mr-2 whitespace-nowrap text-xs text-zinc-500 tabular-nums">{when(e.at)}</span>
              <EventText e={e} reg={e.registrationId ? regById.get(e.registrationId) : undefined} steps={steps} />
            </li>
          ))}
          {lead.events.length === 0 && <li className="text-zinc-500">Kayıt yok.</li>}
        </ol>
        <p className="mt-3 text-xs text-ink-soft">
          Saatler Almanya saatiyle. Link tıklamaları sadece kişisel link (veya kayıttan sonra aynı tarayıcı) ile kaydedilir; IP ve cihaz bilgisi tutulmaz.
        </p>
      </section>
    </div>
  );
}

function dot(e: LeadEvent) {
  if (e.kind === "registered") return "bg-[#c8553d]";
  if (e.kind === "click" && (e.type === "meeting" || e.type === "booking")) return "bg-green-600";
  if (e.kind === "cancelled" || e.type === "registration.cancel") return "bg-red-600";
  if (e.kind === "email") return "bg-[#2a78b5]";
  return "bg-zinc-400";
}

function EventText({ e, reg, steps }: { e: LeadEvent; reg?: LeadRegistration; steps: ReminderStep[] }) {
  const sem = reg ? <span className="text-zinc-500"> · {reg.seminarTitle}</span> : null;
  switch (e.kind) {
    case "registered":
      return (
        <span>
          <b>Kaydoldu</b>{sem}{" "}
          {reg && <SourceBadge source={reg.source} consultant={reg.consultantName} />}
        </span>
      );
    case "click":
      return <span>{CLICK[e.type] ?? e.type}{sem}</span>;
    case "email": {
      const st = statusLabel(e.status ?? "");
      const d = e.details ?? {};
      return (
        <span>
          {e.type === "consultant_notice" ? "Danışmana bildirim gitti" : <>E-posta: <Link href={`/admin/emails/sent/${e.refId}`} className="text-blue-700 hover:underline">{kindLabel(e.type, steps)}</Link></>}
          <span className="ml-1 text-xs text-zinc-500">({st.label}{d.openedAt ? ", açıldı" : ""}{d.clickedAt ? ", tıklandı" : ""})</span>
          {sem}
        </span>
      );
    }
    case "cancelled":
      return <span className="text-red-800">Kaydı iptal edildi ({e.type === "calendar" ? "takvim davetini reddetti" : "admin"}){sem}</span>;
    case "audit": {
      const d = e.details ?? {};
      let extra = "";
      if (e.type === "registration.cancel" || e.type === "registration.restore") extra = d.source === "calendar" ? " (takvim cevabıyla)" : e.refId ? ` (${e.refId})` : "";
      else if (e.type === "lead.followup") extra = `: ${isFollowupStatus(d.status) ? followupStatusLabel[d.status] : ""}${typeof d.followUpOn === "string" ? `, tekrar ara ${d.followUpOn.split("-").reverse().join(".")}` : ""}${e.refId ? ` (${e.refId})` : ""}`;
      else if (e.type === "email.preferences") extra = Array.isArray(d.unsubscribed) && d.unsubscribed.length ? `: çıktı → ${(d.unsubscribed as string[]).map((u) => UNSUB[u] ?? u).join(", ")}` : ": tekrar abone oldu";
      else if (e.type === "registration.update" && Array.isArray(d.changed)) extra = ` (${(d.changed as string[]).join(", ")})${e.refId ? ` · ${e.refId}` : ""}`;
      else if (e.refId) extra = ` (${e.refId})`;
      return <span className={e.type === "registration.cancel" ? "text-red-800" : ""}>{AUDIT[e.type] ?? e.type}{extra}{sem}</span>;
    }
    case "inbox": {
      const d = e.details ?? {};
      return (
        <span>
          {e.type === "in" ? "Bize e-posta yazdı" : "Gelen kutusundan cevap verildi"}
          {e.status ? ` (takvim cevabı: ${e.status === "declined" ? "reddetti" : e.status === "accepted" ? "kabul etti" : "belki"})` : ""}:{" "}
          <Link href={`/admin/inbox/${e.refId}`} className="text-blue-700 hover:underline">{(d.subject as string) || "(konu yok)"}</Link>
        </span>
      );
    }
  }
}
