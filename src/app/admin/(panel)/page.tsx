import Link from "next/link";
import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { seminarSummary, tenantDaily } from "@/lib/stats";
import { DailyRegistrations } from "@/components/admin/charts/Charts";
import { SeminarTable } from "@/components/admin/SeminarTable";
import { PERMANENT_CONFIRM_WORD } from "@/lib/seminar-delete";
import { formatInZone, nowMs } from "@/lib/time";

const statusLabel: Record<string, string> = { draft: "Taslak", published: "Yayında", archived: "Arşiv", deleted: "Silindi" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function doneMessage(sp: Record<string, string | string[] | undefined>) {
  const done = one(sp.done);
  if (done === "bulk") {
    const removed = Number(one(sp.removed)) || 0;
    const trashed = Number(one(sp.trashed)) || 0;
    const parts = [removed ? `${removed} seminer kalıcı silindi` : "", trashed ? `${trashed} seminer Silinenler'e taşındı` : ""].filter(Boolean);
    return parts.length ? parts.join(", ") + "." : "Silinecek seminer bulunamadı.";
  }
  return "";
}

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const sp = await searchParams;
  const trashView = one(sp.view) === "trash";
  const tenant = await getTenant();
  const db = getDb();
  const [all, daily] = await Promise.all([seminarSummary(db, tenant.id), tenantDaily(db, tenant.id, "Europe/Berlin", 30)]);
  const list = all.filter((s) => s.status !== "deleted");
  const trash = all.filter((s) => s.status === "deleted");
  const shown = trashView ? trash : list;
  const msg = doneMessage(sp);
  const maxRegs = Math.max(1, ...shown.map((s) => s.regs));
  const upcoming = list.filter((s) => s.status === "published" && s.startsAt.getTime() > nowMs()).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const next = upcoming[0];
  const upcomingRegs = upcoming.reduce((a, s) => a + s.regs, 0);
  const totalRegs = list.reduce((a, s) => a + s.regs, 0);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Seminerler</h1>
        <Link href="/admin/seminars/new" className="btn">+ Yeni seminer</Link>
      </div>
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card">
          <div className="text-sm text-ink-soft">Sıradaki seminer</div>
          {next ? (
            <Link href={`/admin/seminars/${next.id}`} className="mt-1 block font-semibold hover:text-terra">
              {next.title}
              <span className="block text-sm font-normal text-ink-soft">{formatInZone(next.startsAt, next.timezone)} · {next.regs} kayıt</span>
            </Link>
          ) : (
            <div className="mt-1 text-ink-soft">Yayında seminer yok</div>
          )}
        </div>
        <div className="card">
          <div className="text-sm text-ink-soft">Yaklaşan seminerlerdeki kayıtlar</div>
          <div className="font-display text-4xl">{upcomingRegs}</div>
        </div>
        <div className="card">
          <div className="text-sm text-ink-soft">Tüm zamanlar kayıt</div>
          <div className="font-display text-4xl">{totalRegs}</div>
        </div>
      </section>
      <DailyRegistrations data={daily} title="Son 30 gün: tüm seminerlerde kayıtlar" />
      {msg && <div className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{msg}</div>}
      <div className="flex items-center gap-4 text-sm">
        <Link href="/admin" className={trashView ? "text-zinc-500 hover:underline" : "font-semibold"}>Seminerler ({list.length})</Link>
        <Link href="/admin?view=trash" className={trashView ? "font-semibold" : "text-zinc-500 hover:underline"}>Silinenler ({trash.length})</Link>
      </div>
      {trashView && (
        <p className="text-sm text-ink-soft">
          Silinen seminerlerin linkleri kapalı, hatırlatma gitmez, istatistiklerde sayılmaz. Kayıtlar duruyor: “geri al” ile eski durumuna döner, “sil” ile kayıtlarıyla birlikte kalıcı silinir.
        </p>
      )}
      {shown.length === 0 ? (
        <div className="card text-zinc-600">
          {trashView ? "Silinen seminer yok." : "Henüz seminer yok. Önce danışmanları ekleyin, sonra bir seminer oluşturun."}
        </div>
      ) : (
        <SeminarTable
          key={trashView ? "trash" : "list"}
          trashView={trashView}
          confirmWord={PERMANENT_CONFIRM_WORD}
          maxRegs={maxRegs}
          rows={shown.map((s) => ({
            id: s.id,
            title: s.title,
            status: s.status,
            statusLabel: statusLabel[s.status] ?? s.status,
            date: formatInZone(s.startsAt, s.timezone),
            regs: s.regs,
            clicks: s.clicks,
            pool: s.pool,
            joins: s.joins,
          }))}
        />
      )}
    </div>
  );
}
