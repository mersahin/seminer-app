import { and, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { restoreConsultantAction } from "@/app/admin/actions";
import { ConsultantForm } from "@/components/admin/ConsultantForm";
import { DeleteConsultantButton } from "@/components/admin/DeleteConsultantButton";
import { RegistrantContactEdit, RegistrantNameEdit } from "@/components/admin/RegistrantEdit";
import { getDb } from "@/db";
import { consultants, registrations, seminarConsultants, seminars } from "@/db/schema";
import { BookingLinkEdit, BookingSourceBadge } from "@/components/admin/BookingLinkEdit";
import { PAGE_SIZE, Pager, parsePage, SummaryChips } from "@/components/admin/ListTools";
import { bookingSourceLabel, resolveBooking } from "@/lib/booking";
import { getTenant } from "@/lib/data";
import { consultantRegistrants, consultantSeminars, hasFilter, parseRegistrantFilter, type ConsultantRegistrant, type RegistrantFilter } from "@/lib/consultant-registrants";
import { phaseBoundaries } from "@/lib/phase";

/** Admin views are read in the base zone (Germany). */
const TZ = "Europe/Berlin";

const short = (d: Date) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
const dayOnly = (d: Date) => new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "–");

function qs(base: string, f: RegistrantFilter, over: Partial<RegistrantFilter> = {}, page = 1) {
  const m = { ...f, ...over };
  const p = new URLSearchParams();
  if (m.seminarId) p.set("s", m.seminarId);
  if (m.source) p.set("src", m.source);
  if (m.from) p.set("from", m.from);
  if (m.to) p.set("to", m.to);
  if (m.attendance) p.set("att", m.attendance);
  if (m.q) p.set("q", m.q);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return `${base}${s ? `?${s}` : ""}#kayitlar`;
}

export default async function EditConsultant({ params, searchParams }: PageProps<"/admin/consultants/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const filter = parseRegistrantFilter(sp);
  const page = parsePage(sp.page);
  const tenant = await getTenant();
  const db = getDb();
  const [c] = await db.select().from(consultants).where(and(eq(consultants.id, id), eq(consultants.tenantId, tenant.id))).limit(1);
  if (!c) notFound();
  // Max 3 parallel queries here (Workers + Hyperdrive hang above ~5).
  const [regsBySeminar, perSeminar, overrides] = await Promise.all([
    db
      .select({ seminar: seminars, n: sql<number>`count(*)::int` })
      .from(registrations)
      .innerJoin(seminars, eq(seminars.id, registrations.seminarId))
      .where(eq(registrations.consultantId, c.id))
      .groupBy(seminars.id),
    consultantSeminars(db, tenant.id, c.id),
    db
      .select({ seminarId: seminarConsultants.seminarId, url: seminarConsultants.bookingUrl })
      .from(seminarConsultants)
      .where(eq(seminarConsultants.consultantId, c.id)),
  ]);
  // Registrants are shown per seminar (DMN 17 Dec): one seminar block open at a time (?s=, default: the next/latest seminar).
  // ?all=1, or a filter without a seminar, shows one flat list over all seminars.
  const flat = sp.all === "1" || (!filter.seminarId && hasFilter(filter));
  const soon = new Date().getTime() - 86_400_000;
  const defaultOpen = ([...perSeminar].filter((x) => x.startsAt.getTime() >= soon).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0] ?? perSeminar[0])?.seminarId ?? null;
  const openId = flat || sp.s === "none" ? null : (filter.seminarId ?? defaultOpen);
  const listFilter = flat ? filter : { ...filter, seminarId: openId ?? undefined };
  const people = flat || openId ? await consultantRegistrants(db, tenant.id, c.id, listFilter, TZ, PAGE_SIZE, (page - 1) * PAGE_SIZE) : Object.assign([], { total: 0 });
  const overrideBy = new Map(overrides.filter((o) => o.url).map((o) => [o.seminarId, o.url as string]));
  const peopleTotal = people.total ?? people.length;
  const fallback = resolveBooking({ hasConsultant: true, tenantDefault: tenant.defaultBookingUrl });
  const effectiveDefault = c.bookingUrl ? { url: c.bookingUrl, source: "consultant" as const } : fallback;
  const now = new Date();
  const total = regsBySeminar.reduce((a, r) => a + Number(r.n), 0);
  const open = regsBySeminar.filter((r) => phaseBoundaries(r.seminar).endAt > now).reduce((a, r) => a + Number(r.n), 0);
  const sum = (k: "own" | "pool" | "total" | "joined" | "booked" | "linkViews") => perSeminar.reduce((a, x) => a + x[k], 0);
  const base = `/admin/consultants/${c.id}`;
  const filtered = hasFilter(filter);
  const deleted = !!c.deletedAt;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{c.name}</h1>
        {deleted && <span className="rounded bg-red-100 px-2 py-0.5 text-sm font-semibold text-red-800">silindi</span>}
        {!deleted && <a href="#bilgiler" className="ml-auto text-sm text-blue-700 hover:underline">Bilgileri düzenle ↓</a>}
        <Link href="/admin/consultants" className={`${deleted ? "ml-auto " : ""}text-sm text-blue-700 hover:underline`}>← Danışmanlar</Link>
      </div>

      {deleted ? (
        <section className="card flex flex-wrap items-center gap-3 border border-red-200 text-sm">
          <div>Bu danışman silindi. Kayıtları ve istatistikleri aşağıda duruyor; linkleri genel seminer linki gibi çalışıyor.</div>
          <form action={restoreConsultantAction} className="ml-auto">
            <input type="hidden" name="id" value={c.id} />
            <button className="btn-secondary py-1.5 text-sm">Geri al</button>
          </form>
        </section>
      ) : null}

      {!deleted && (
        <section className="card space-y-3 border-terra/30" id="randevu" data-testid="booking-card">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Randevu linki</h2>
            <BookingSourceBadge source={effectiveDefault.source} label={c.bookingUrl ? "Danışmanın kendi linki" : bookingSourceLabel[effectiveDefault.source]} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-soft">Varsayılan:</span>
            <BookingLinkEdit consultantId={c.id} value={c.bookingUrl} wide emptyLabel={fallback.url ? `girilmemiş, genel link kullanılır (${fallback.url.replace(/^https?:\/\//, "")})` : "girilmemiş"} />
          </div>
          <p className="text-xs text-ink-soft">
            Seminerin 45. dakikasından sonra bu danışmanın kişileri bu linke yönlenir. Bir seminerde farklı link gerekiyorsa aşağıdaki
            &quot;Seminerler ve gelenler&quot; tablosunda o seminere özel link gir; özel link varsa o geçerli olur.
          </p>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Toplam kayıt" value={sum("total")} />
        <Stat label="Kendi linkinden" value={sum("own")} />
        <Stat label="Havuzdan atanan" value={sum("pool")} />
        <Stat label="Toplantıya katılan" value={sum("joined")} note={pct(sum("joined"), sum("total"))} />
        <Stat label="Randevu tıklaması" value={sum("booked")} note={pct(sum("booked"), sum("total"))} />
      </section>

      <section className="card overflow-x-auto p-0" id="seminerler">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <h2 className="text-lg font-semibold">Seminerler ve gelenler</h2>
          <span className="text-xs text-ink-soft">Seminere tıkla: o seminere bu danışmanla kayıt olanlar açılır. Aynı kişi başka bir seminere de kaydolduysa orada ayrıca görünür.</span>
          {!flat && perSeminar.length > 0 && (
            <Link href={`${base}?all=1#kayitlar`} className="ml-auto text-sm text-blue-700 hover:underline">Tüm seminerler tek listede</Link>
          )}
        </div>
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Seminer</th>
              <th className="p-3">Tarih</th>
              <th className="p-3 text-right" title="Danışman linkinin açılma sayısı">Link açılma</th>
              <th className="p-3 text-right">Kendi linki</th>
              <th className="p-3 text-right">Havuz</th>
              <th className="p-3 text-right">Toplam</th>
              <th className="p-3 text-right">Katıldı</th>
              <th className="p-3 text-right">Randevu tık.</th>
              <th className="p-3" title="Boşsa danışmanın varsayılan linki kullanılır">Randevu linki (bu seminer)</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {perSeminar.map((s) => {
              const isOpen = openId === s.seminarId;
              return [
                <tr key={s.seminarId} className={`border-t border-zinc-100 ${isOpen ? "bg-sand/50" : ""}`} data-testid="consultant-seminar" data-seminar={s.seminarId}>
                  <td className="p-3 font-medium">
                    <Link
                      href={isOpen ? `${base}?s=none#seminerler` : qs(base, {}, { seminarId: s.seminarId })}
                      className="inline-flex items-start gap-1.5 text-blue-700 hover:underline"
                      aria-expanded={isOpen}
                      title={isOpen ? "Kapat" : "Bu seminere bu danışmanla kayıt olanları göster"}
                    >
                      <span aria-hidden className="mt-0.5 inline-block w-3 text-xs text-ink-soft">{isOpen ? "▾" : "▸"}</span>
                      <span>{s.title}</span>
                    </Link>
                    {s.status !== "published" && <span className="ml-1 text-xs text-zinc-500">({s.status === "draft" ? "taslak" : "arşiv"})</span>}
                  </td>
                  <td className="p-3 whitespace-nowrap">{dayOnly(s.startsAt)}</td>
                  <td className="p-3 text-right">{s.linkViews}</td>
                  <td className="p-3 text-right">{s.own}</td>
                  <td className="p-3 text-right">{s.pool}</td>
                  <td className="p-3 text-right font-semibold">{s.total}</td>
                  <td className="p-3 text-right">{s.joined} <span className="text-zinc-500">({pct(s.joined, s.total)})</span></td>
                  <td className="p-3 text-right">{s.booked}</td>
                  <td className="p-3">
                    {deleted ? (
                      <span className="text-xs text-zinc-400">—</span>
                    ) : (
                      <BookingLinkEdit consultantId={c.id} seminarId={s.seminarId} value={overrideBy.get(s.seminarId) ?? null} emptyLabel="varsayılan" />
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap text-right">
                    <Link href={`/admin/seminars/${s.seminarId}?c=${c.id}#kayitlar`} className="text-xs text-blue-700 hover:underline">Seminer sayfasında →</Link>
                  </td>
                </tr>,
                isOpen ? (
                  <tr key={`${s.seminarId}-open`} className="bg-sand/20">
                    <td colSpan={10} className="!p-0">
                      <div id="kayitlar" className="space-y-2 border-l-4 border-terra/60 px-3 py-3 sm:px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <SummaryChips
                            items={[
                              { label: filtered && hasFilter({ ...filter, seminarId: undefined }) ? "filtreye uyan" : "kayıt", value: peopleTotal, active: true },
                              { label: "katıldı", value: s.joined, href: qs(base, filter, { seminarId: s.seminarId, attendance: "joined" }), tone: "ok" },
                              { label: "katılmadı", value: Math.max(0, s.total - s.joined), href: qs(base, filter, { seminarId: s.seminarId, attendance: "absent" }) },
                              { label: "randevu tık.", value: s.booked, href: qs(base, filter, { seminarId: s.seminarId, attendance: "booked" }) },
                            ]}
                          />
                        </div>
                        <RegistrantFilterForm base={base} filter={filter} seminarId={s.seminarId} />
                        <RegistrantTable rows={people} showSeminar={false} base={base} emptyText={hasFilter({ ...filter, seminarId: undefined }) ? "Bu filtreye uyan kayıt yok." : "Bu seminere bu danışmanla kayıt yok."} />
                        <Pager page={page} total={peopleTotal} href={(p) => qs(base, filter, { seminarId: s.seminarId }, p)} />
                      </div>
                    </td>
                  </tr>
                ) : null,
              ];
            })}
            {perSeminar.length === 0 && (
              <tr><td className="p-3 text-zinc-500" colSpan={10}>Henüz hiçbir seminerde kaydı yok.</td></tr>
            )}
          </tbody>
        </table>
        <p className="p-3 text-xs text-ink-soft">Saatler Almanya saatiyle (Europe/Berlin). Kayıt zamanı o seminere kayıt zamanıdır. &quot;Toplantı&quot; ve &quot;Randevu tık.&quot; kişisel linkten ilk tıklama zamanıdır.</p>
      </section>

      {flat && (
        <section className="card overflow-x-auto p-0">
          <div id="kayitlar" className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold">Tüm seminerler tek listede</h2>
              <SummaryChips items={[{ label: filtered ? "filtreye uyan" : "kayıt", value: peopleTotal, active: true }]} />
              <Link href={`${base}#seminerler`} className="ml-auto text-sm text-blue-700 hover:underline">Seminerlere göre göster</Link>
            </div>
            <RegistrantFilterForm base={base} filter={filter} perSeminar={perSeminar} />
          </div>
          <RegistrantTable rows={people} showSeminar base={base} emptyText={filtered ? "Bu filtreye uyan kayıt yok." : "Henüz bu danışmanla gelen kayıt yok."} />
          <Pager page={page} total={peopleTotal} href={(p) => qs(base, filter, {}, p)} />
        </section>
      )}

      {!deleted && (
        <section id="bilgiler" className="space-y-2">
          <h2 className="text-lg font-semibold">Danışman bilgileri</h2>
          <p className="text-sm text-amber-700">Kodu değiştirirsen daha önce paylaşılan linkler çalışmaz.</p>
          <ConsultantForm
            initial={{ id: c.id, name: c.name, code: c.code, email: c.email ?? "", phone: c.phone ?? "", bookingUrl: c.bookingUrl ?? "", weight: c.weight, active: c.active }}
          />
        </section>
      )}

      {!deleted && (
        <section className="card flex flex-wrap items-center gap-3 border border-red-200">
          <div className="text-sm">
            <div className="font-semibold">Danışmanı sil</div>
            <div className="text-ink-soft">{total} kayıt. Kayıtlar ve istatistikler korunur, linkler genel seminer linki gibi çalışır.</div>
          </div>
          <DeleteConsultantButton
            id={c.id}
            name={c.name}
            registrations={total}
            openRegistrations={open}
            className="ml-auto rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
          />
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="font-display text-2xl tabular-nums sm:text-3xl">
        {value.toLocaleString("tr-TR")}
        {note && <span className="ml-2 text-base text-ink-soft">{note}</span>}
      </div>
    </div>
  );
}

function RegistrantFilterForm({ base, filter, seminarId, perSeminar }: { base: string; filter: RegistrantFilter; seminarId?: string; perSeminar?: { seminarId: string; title: string; startsAt: Date }[] }) {
  const sel = "rounded border border-zinc-300 px-2 py-1.5";
  return (
    // GET form: values live in the URL, so nothing typed is ever lost.
    <form method="get" action={`${base}#kayitlar`} className="flex flex-wrap items-end gap-2 text-sm">
      {seminarId && <input type="hidden" name="s" value={seminarId} />}
      {perSeminar && <input type="hidden" name="all" value="1" />}
      {perSeminar && (
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-soft">Seminer</span>
          <select name="s" defaultValue={filter.seminarId ?? ""} className={sel}>
            <option value="">Tüm seminerler</option>
            {perSeminar.map((s) => (
              <option key={s.seminarId} value={s.seminarId}>{s.title} ({dayOnly(s.startsAt)})</option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-xs text-ink-soft">Nasıl geldi</span>
        <select name="src" defaultValue={filter.source ?? ""} className={sel}>
          <option value="">Hepsi</option>
          <option value="own">Kendi linki</option>
          <option value="pool">Havuzdan atanan</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-ink-soft">Katılım</span>
        <select name="att" defaultValue={filter.attendance ?? ""} className={sel}>
          <option value="">Hepsi</option>
          <option value="joined">Toplantıya katıldı</option>
          <option value="absent">Katılmadı</option>
          <option value="booked">Randevu linkine tıkladı</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-ink-soft">Kayıt (başlangıç)</span>
        <input type="date" name="from" defaultValue={filter.from ?? ""} className="rounded border border-zinc-300 px-2 py-1" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-ink-soft">Kayıt (bitiş)</span>
        <input type="date" name="to" defaultValue={filter.to ?? ""} className="rounded border border-zinc-300 px-2 py-1" />
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-xs text-ink-soft">Ara</span>
        <input name="q" defaultValue={filter.q ?? ""} placeholder="İsim, e-posta, telefon…" className="input w-48 py-1.5 text-sm sm:w-56" />
      </label>
      <button className="btn-secondary py-1.5 text-sm">Filtrele</button>
      {hasFilter({ ...filter, seminarId: undefined }) && (
        <Link href={qs(base, {}, { seminarId: perSeminar ? undefined : seminarId })} className="py-1.5 text-sm text-blue-700 hover:underline">Filtreyi temizle</Link>
      )}
    </form>
  );
}

function RegistrantTable({ rows, showSeminar, base, emptyText }: { rows: ConsultantRegistrant[]; showSeminar: boolean; base: string; emptyText: string }) {
  const cols = showSeminar ? 7 : 6;
  return (
    <table className="w-full text-sm">
      <thead className="bg-zinc-50 text-left text-zinc-500">
        <tr>
          <th className="p-3">Ad Soyad</th>
          <th className="p-3">İletişim</th>
          {showSeminar && <th className="p-3">Seminer</th>}
          <th className="p-3">Nasıl geldi</th>
          <th className="p-3">Kayıt zamanı</th>
          <th className="p-3">Toplantı</th>
          <th className="p-3">Randevu tık.</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-zinc-100 bg-white" data-testid="consultant-registrant" data-registration={r.id}>
            <td className="p-3 font-medium"><RegistrantNameEdit r={r} /></td>
            <td className="p-3"><RegistrantContactEdit r={r} /></td>
            {showSeminar && (
              <td className="p-3">
                <Link href={qs(base, {}, { seminarId: r.seminarId })} className="hover:underline">{r.seminarTitle}</Link>
                <div className="text-xs text-zinc-500">{dayOnly(r.seminarStartsAt)}</div>
              </td>
            )}
            <td className="p-3">
              {r.source === "consultant_link" ? (
                <span className="whitespace-nowrap rounded bg-[#c8553d]/15 px-1.5 py-0.5 text-xs font-semibold text-[#8a3324]">Kendi linki</span>
              ) : (
                <span className="rounded bg-[#2a78b5]/15 px-1.5 py-0.5 text-xs font-semibold text-[#1d5683]" title={r.source === "admin" ? "Admin tarafından eklendi" : "Genel linkten geldi, bu danışmana atandı"}>
                  {r.source === "admin" ? "Admin" : "Havuz"}
                </span>
              )}
              {r.invitedById && (
                <Link href={`/admin/leads/${r.invitedById}`} className="mt-0.5 block text-xs text-blue-700 hover:underline" data-testid="invited-by">
                  Davet eden: {r.inviterName ?? "silinmiş kayıt"}
                </Link>
              )}
              {r.invitedCount > 0 && (
                <span className="mt-0.5 block text-xs text-zinc-500" data-testid="invited-count" title="Bu kişinin davet linkiyle kayıt olanlar (iptaller hariç)">
                  {r.invitedCount} kişi davet etti
                </span>
              )}
            </td>
            <td className="p-3 whitespace-nowrap">{short(r.createdAt)}</td>
            <td className="p-3 whitespace-nowrap">{r.joinedAt ? <span className="text-green-800">✓ {short(r.joinedAt)}</span> : <span className="text-zinc-400">—</span>}</td>
            <td className="p-3 whitespace-nowrap">{r.bookedAt ? <span className="text-green-800">✓ {short(r.bookedAt)}</span> : <span className="text-zinc-400">—</span>}</td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr><td className="p-3 text-zinc-500" colSpan={cols}>{emptyText}</td></tr>
        )}
      </tbody>
    </table>
  );
}
