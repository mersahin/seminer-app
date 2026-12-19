import Link from "next/link";
import { Pager } from "@/components/admin/ListTools";
import { asc, eq, isNull, and } from "drizzle-orm";
import { getDb } from "@/db";
import { consultants, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { hasLeadFilter, leadStats, listLeads, parseLeadFilter, type LeadFilter } from "@/lib/leads";
import { formatPhone } from "@/lib/phone";
import { ConsentBadges, SourceBadge } from "@/components/admin/LeadBadges";
import { berlinToday } from "@/lib/lead-followup";
import { FOLLOWUP_STATUSES, followupStatusLabel } from "@/lib/lead-followup-status";

export const metadata = { title: "Leadler" };

const TZ = "Europe/Berlin";
const PAGE = 100;
const day = (d: Date) => new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

function href(f: LeadFilter, page = 1) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.consent) p.set("consent", f.consent);
  if (f.attendance) p.set("att", f.attendance);
  if (f.repeat) p.set("repeat", "1");
  if (f.consultantId) p.set("c", f.consultantId);
  if (f.seminarId) p.set("s", f.seminarId);
  if (f.status) p.set("st", f.status);
  if (f.due) p.set("due", "1");
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return `/admin/leads${s ? `?${s}` : ""}`;
}

/**
 * Everyone who ever registered, one row per e-mail address, newest activity first.
 * Read-only: data is edited on the lead page or the seminar lists.
 */
export default async function LeadsPage({ searchParams }: PageProps<"/admin/leads">) {
  const sp = await searchParams;
  const filter = parseLeadFilter(sp);
  const page = Math.max(1, Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1);
  const tenant = await getTenant();
  const db = getDb();
  // Sequential on purpose: Workers + Hyperdrive hang with many parallel queries.
  const stats = await leadStats(db, tenant.id);
  const { rows, total } = await listLeads(db, tenant.id, filter, page, PAGE);
  const cons = await db
    .select({ id: consultants.id, name: consultants.name })
    .from(consultants)
    .where(and(eq(consultants.tenantId, tenant.id), isNull(consultants.deletedAt)))
    .orderBy(asc(consultants.name));
  const sems = await db
    .select({ id: seminars.id, title: seminars.title, startsAt: seminars.startsAt })
    .from(seminars)
    .where(eq(seminars.tenantId, tenant.id))
    .orderBy(asc(seminars.startsAt));
  const filtered = hasLeadFilter(filter);
  const today = berlinToday();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Leadler</h1>
        <p className="text-sm text-ink-soft">
          Bugüne kadar kaydolan herkes, e-posta adresine göre tek satırda. Bir kişiye tıklayınca tüm geçmişini (seminerler, hangi danışmanın linkiyle geldiği, katılım, e-postalar) görürsün.
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Toplam lead" value={stats.total} />
        <Stat label="İletişim izni var" value={stats.contact} note={pct(stats.contact, stats.total)} href={href({ consent: "contact" })} />
        <Stat label="WhatsApp izni" value={stats.whatsapp} note={pct(stats.whatsapp, stats.total)} href={href({ consent: "whatsapp" })} />
        <Stat label="Birden çok seminer" value={stats.repeat} href={href({ repeat: true })} />
        <Stat label="En az bir toplantıya girdi" value={stats.joined} note={pct(stats.joined, stats.total)} href={href({ attendance: "joined" })} />
        <Stat label="Aranacak (bugün ve geçmiş)" value={stats.due} href={href({ due: true })} />
      </section>

      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Yeni bir program için yalnızca <b>İletişim izni</b> (veya ilgili kanal için izni) olan kişilere ulaşın. İzni olmayanlara sadece kaydoldukları seminerle ilgili e-posta gider (DSGVO).
      </p>

      {/* GET form: values live in the URL, nothing typed is lost. */}
      <form method="get" action="/admin/leads" className="card flex flex-wrap items-end gap-2 text-sm">
        <label className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-xs text-ink-soft">Ara</span>
          <input name="q" defaultValue={filter.q ?? ""} placeholder="İsim, e-posta, telefon…" className="input w-56 py-1.5 text-sm" />
        </label>
        <label className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-xs text-ink-soft">İzin</span>
          <select name="consent" defaultValue={filter.consent ?? ""} className="max-w-full rounded border border-zinc-300 px-2 py-1.5">
            <option value="">Hepsi</option>
            <option value="contact">İletişim izni var</option>
            <option value="email">E-posta izni var</option>
            <option value="whatsapp">WhatsApp izni var</option>
            <option value="none">İsteğe bağlı izin yok</option>
          </select>
        </label>
        <label className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-xs text-ink-soft">Katılım</span>
          <select name="att" defaultValue={filter.attendance ?? ""} className="max-w-full rounded border border-zinc-300 px-2 py-1.5">
            <option value="">Hepsi</option>
            <option value="joined">Toplantıya girdi</option>
            <option value="absent">Hiç girmedi</option>
            <option value="booked">Randevu linkine tıkladı</option>
          </select>
        </label>
        <label className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-xs text-ink-soft">Danışman</span>
          <select name="c" defaultValue={filter.consultantId ?? ""} className="max-w-full rounded border border-zinc-300 px-2 py-1.5">
            <option value="">Hepsi</option>
            {cons.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-xs text-ink-soft">Seminer</span>
          <select name="s" defaultValue={filter.seminarId ?? ""} className="max-w-full rounded border sm:max-w-64 border-zinc-300 px-2 py-1.5">
            <option value="">Hepsi</option>
            {sems.map((s) => (
              <option key={s.id} value={s.id}>{s.title} ({day(s.startsAt)})</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-xs text-ink-soft">Takip</span>
          <select name="st" defaultValue={filter.status ?? ""} className="max-w-full rounded border border-zinc-300 px-2 py-1.5">
            <option value="">Hepsi</option>
            {FOLLOWUP_STATUSES.map((st) => (
              <option key={st} value={st}>{followupStatusLabel[st]}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 pb-1.5">
          <input type="checkbox" name="due" value="1" defaultChecked={!!filter.due} />
          <span>Aranacaklar</span>
        </label>
        <label className="flex items-center gap-1.5 pb-1.5">
          <input type="checkbox" name="repeat" value="1" defaultChecked={!!filter.repeat} />
          <span>Birden çok seminer</span>
        </label>
        <button className="btn py-1.5 text-sm">Filtrele</button>
        {filtered && <Link href="/admin/leads" className="py-1.5 text-sm text-blue-700 hover:underline">Filtreyi temizle</Link>}
      </form>

      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Kişi</th>
              <th className="p-3">İlk nasıl geldi</th>
              <th className="p-3 text-right">Seminer</th>
              <th className="p-3 text-right">Katıldı</th>
              <th className="p-3">Son kayıt</th>
              <th className="p-3">İzinler</th>
              <th className="p-3">Takip</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-zinc-100 align-top" data-testid="lead-row">
                <td className="p-3">
                  <Link href={`/admin/leads/${r.id}`} className="font-medium text-blue-700 hover:underline">
                    {r.firstName} {r.lastName}
                  </Link>
                  <div className="text-zinc-600">{r.email}</div>
                  {r.phone && <div className="text-zinc-500">{formatPhone(r.phone)}</div>}
                </td>
                <td className="p-3">
                  <SourceBadge source={r.firstSource} consultant={r.firstConsultant} />
                  <div className="mt-1 text-xs text-zinc-500">{r.firstSeminar} · {day(r.firstAt)}</div>
                </td>
                <td className="p-3 text-right tabular-nums">
                  {r.seminars}
                  {r.cancelled > 0 && <div className="text-xs text-red-700">{r.cancelled} iptal</div>}
                </td>
                <td className="p-3 text-right tabular-nums">
                  {r.joined > 0 ? <span className="text-green-800">{r.joined}</span> : <span className="text-zinc-400">0</span>}
                  {r.booked && <div className="text-xs text-green-800" title="Randevu linkine tıkladı">randevu</div>}
                </td>
                <td className="p-3">
                  <div>{day(r.lastAt)}</div>
                  {r.seminars > 1 && <div className="text-xs text-zinc-500">{r.lastSeminar}{r.lastConsultant ? ` · ${r.lastConsultant}` : ""}</div>}
                </td>
                <td className="p-3">
                  <ConsentBadges contact={r.contactConsent} email={r.marketingConsent} whatsapp={r.whatsappConsent} unsubscribed={r.unsubscribed} />
                </td>
                <td className="p-3" data-testid="lead-followup-cell">
                  {r.followupStatus !== "new" && <div className="whitespace-nowrap">{followupStatusLabel[r.followupStatus]}</div>}
                  {r.followUpOn && (
                    <div className={`whitespace-nowrap text-xs ${r.followUpOn <= today ? "font-semibold text-amber-800" : "text-zinc-500"}`}>
                      ara: {r.followUpOn.split("-").reverse().join(".")}
                    </div>
                  )}
                  {r.followupStatus === "new" && !r.followUpOn && <span className="text-zinc-400">—</span>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="p-3 text-zinc-500">{filtered ? "Bu filtreye uyan lead yok." : "Henüz kayıt yok."}</td></tr>
            )}
          </tbody>
        </table>
        <Pager page={page} total={total} pageSize={PAGE} href={(p) => href(filter, p)} noun="lead" always />
        <p className="px-3 pb-3 text-xs text-ink-soft">İzinler kişinin en son kaydındaki tercihidir. Tarihler Almanya saatiyle.</p>
      </section>
    </div>
  );
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "");

function Stat({ label, value, note, href }: { label: string; value: number; note?: string; href?: string }) {
  const body = (
    <>
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="font-display text-3xl tabular-nums">
        {value.toLocaleString("tr-TR")}
        {note && <span className="ml-2 text-base text-ink-soft">{note}</span>}
      </div>
    </>
  );
  return href ? (
    <Link href={href} className="card block hover:ring-2 hover:ring-gold/50">{body}</Link>
  ) : (
    <div className="card">{body}</div>
  );
}
