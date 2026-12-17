import { and, asc, eq, isNull, sql } from "drizzle-orm";
import Link from "next/link";
import { restoreConsultantAction } from "@/app/admin/actions";
import { ConsultantForm } from "@/components/admin/ConsultantForm";
import { DeleteConsultantButton } from "@/components/admin/DeleteConsultantButton";
import { getDb } from "@/db";
import { consultants, registrations, seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { phaseBoundaries } from "@/lib/phase";
import { BookingLinkEdit } from "@/components/admin/BookingLinkEdit";
import { PAGE_SIZE, Pager, parsePage, SummaryChips } from "@/components/admin/ListTools";

type View = "" | "active" | "passive" | "nobooking" | "noemail";
const VIEWS: View[] = ["", "active", "passive", "nobooking", "noemail"];

export default async function ConsultantsPage({ searchParams }: PageProps<"/admin/consultants">) {
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k])?.trim() ?? "";
  const q = one("q").slice(0, 100);
  const view = (VIEWS.includes(one("f") as View) ? one("f") : "") as View;
  const page = parsePage(sp.page);
  const href = (o: { f?: View; q?: string; page?: number } = {}) => {
    const u = new URLSearchParams();
    const f = o.f ?? view;
    const qq = o.q ?? q;
    if (f) u.set("f", f);
    if (qq) u.set("q", qq);
    if (o.page && o.page > 1) u.set("page", String(o.page));
    const str = u.toString();
    return `/admin/consultants${str ? `?${str}` : ""}`;
  };
  const tenant = await getTenant();
  const db = getDb();
  const [all, regCounts, seminarList] = await Promise.all([
    db.select().from(consultants).where(eq(consultants.tenantId, tenant.id)).orderBy(asc(consultants.name)),
    db
      .select({ consultantId: registrations.consultantId, seminarId: registrations.seminarId, n: sql<number>`count(*)::int` })
      .from(registrations)
      .where(and(eq(registrations.tenantId, tenant.id), isNull(registrations.cancelledAt)))
      .groupBy(registrations.consultantId, registrations.seminarId),
    db.select().from(seminars).where(eq(seminars.tenantId, tenant.id)),
  ]);
  const now = new Date();
  const openSeminars = new Set(seminarList.filter((s) => phaseBoundaries(s).endAt > now).map((s) => s.id));
  const counts = new Map<string, { total: number; open: number }>();
  for (const r of regCounts) {
    if (!r.consultantId) continue;
    const c = counts.get(r.consultantId) ?? { total: 0, open: 0 };
    c.total += Number(r.n);
    if (openSeminars.has(r.seminarId)) c.open += Number(r.n);
    counts.set(r.consultantId, c);
  }
  const live = all.filter((c) => !c.deletedAt);
  const deleted = all.filter((c) => c.deletedAt);
  const needle = q.toLocaleLowerCase("tr-TR");
  const matchesQ = (c: (typeof all)[number]) =>
    !needle || [c.name, c.code, c.email ?? "", c.phone ?? "", c.bookingUrl ?? ""].some((x) => x.toLocaleLowerCase("tr-TR").includes(needle));
  const inView = (c: (typeof all)[number], v: View) =>
    v === "active" ? c.active : v === "passive" ? !c.active : v === "nobooking" ? !c.bookingUrl : v === "noemail" ? !c.email : true;
  const searched = live.filter(matchesQ);
  const filtered = searched.filter((c) => inView(c, view));
  const list = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const countOf = (v: View) => searched.filter((c) => inView(c, v)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Danışmanlar</h1>
        <a href="#yeni" className="btn-secondary ml-auto py-1.5 text-sm">+ Yeni danışman</a>
      </div>
      <div className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <SummaryChips
            items={[
              { label: "toplam", value: countOf(""), href: href({ f: "", page: 1 }), active: view === "" },
              { label: "aktif", value: countOf("active"), href: href({ f: "active" }), active: view === "active", tone: "ok" },
              { label: "pasif", value: countOf("passive"), href: href({ f: "passive" }), active: view === "passive" },
              { label: "randevu linki yok", value: countOf("nobooking"), href: href({ f: "nobooking" }), active: view === "nobooking", tone: countOf("nobooking") ? "warn" : "default", title: "Bu danışmanların kişileri varsayılan randevu linkine gider" },
              { label: "e-posta yok", value: countOf("noemail"), href: href({ f: "noemail" }), active: view === "noemail", tone: countOf("noemail") ? "warn" : "default", title: "Yeni katılımcı bildirimi gitmez" },
            ]}
          />
          {/* GET form: the search lives in the URL, nothing typed is lost. */}
          <form method="get" className="ml-auto flex gap-2">
            {view && <input type="hidden" name="f" value={view} />}
            <input name="q" defaultValue={q} placeholder="İsim, kod, e-posta, link…" className="input w-48 py-1.5 text-sm sm:w-64" />
            <button className="btn-secondary py-1.5 text-sm">Ara</button>
          </form>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-zinc-500">
            <tr>
              <th className="p-3">Ad</th>
              <th className="p-3">Kod</th>
              <th className="p-3">E-posta</th>
              <th className="p-3" title="Varsayılan randevu linki; seminere özel link danışman sayfasından veya seminer sayfasından girilir">Randevu linki</th>
              <th className="p-3" title="Havuz ağırlığı">Ağ.</th>
              <th className="p-3 text-right">Kayıt</th>
              <th className="p-3">Durum</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className="border-t border-zinc-100">
                <td className="p-3 font-medium">
                  <Link className="text-blue-700 hover:underline" href={`/admin/consultants/${c.id}`}>{c.name}</Link>
                </td>
                <td className="p-3 font-mono">{c.code}</td>
                <td className="p-3">{c.email || <span className="text-amber-700" title="Yeni katılımcı bildirimi gitmez">e-posta yok</span>}</td>
                <td className="min-w-[13rem] p-3"><BookingLinkEdit consultantId={c.id} value={c.bookingUrl} emptyLabel="varsayılan" /></td>
                <td className="p-3">{c.weight}</td>
                <td className="p-3 text-right">{counts.get(c.id)?.total ?? 0}</td>
                <td className="p-3">{c.active ? <span className="text-green-800">Aktif</span> : <span className="text-zinc-500">Pasif</span>}</td>
                <td className="p-3 text-right">
                  <DeleteConsultantButton
                    id={c.id}
                    name={c.name}
                    registrations={counts.get(c.id)?.total ?? 0}
                    openRegistrations={counts.get(c.id)?.open ?? 0}
                  />
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td className="p-3 text-zinc-500" colSpan={8}>{live.length ? "Bu filtreye uyan danışman yok." : "Henüz danışman yok."}</td></tr>
            )}
          </tbody>
        </table>
        <Pager page={page} total={filtered.length} href={(p) => href({ page: p })} noun="danışman" />
      </div>
      <h2 id="yeni" className="text-lg font-semibold">Yeni danışman</h2>
      <ConsultantForm initial={{ name: "", code: "", email: "", phone: "", bookingUrl: "", weight: 1, active: true }} />

      {deleted.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">Silinen danışmanlar ({deleted.length})</summary>
          <p className="mt-2 text-sm text-ink-soft">
            Kayıtları ve istatistikleri korunur. Link kodları rezerve kalır; geri alınca linkler tekrar bu danışmana çalışır.
          </p>
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {deleted.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <Link href={`/admin/consultants/${c.id}`} className="font-medium text-blue-700 hover:underline">{c.name}</Link>
                <span className="font-mono text-zinc-500">{c.code}</span>
                <span className="text-zinc-500">{counts.get(c.id)?.total ?? 0} kayıt</span>
                <form action={restoreConsultantAction} className="ml-auto">
                  <input type="hidden" name="id" value={c.id} />
                  <button className="text-xs text-blue-700 hover:underline">Geri al</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
