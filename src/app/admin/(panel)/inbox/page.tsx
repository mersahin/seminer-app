import Link from "next/link";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { forwardTargets } from "@/lib/inbox";
import { formatInZone } from "@/lib/time";

const PAGE = 50;

type Row = {
  thread_id: string;
  subject: string | null;
  from_email: string;
  from_name: string | null;
  last_at: Date;
  count: number;
  unread: number;
  replied: boolean;
  preview: string | null;
  total: number;
};

/** Shared inbox: mail to info@ (Cloudflare Email Routing), one row per conversation, newest first. */
export default async function InboxPage({ searchParams }: PageProps<"/admin/inbox">) {
  const q = await searchParams;
  const s = (k: string) => (typeof q[k] === "string" ? (q[k] as string).trim() : "");
  const search = s("q").slice(0, 100);
  const unreadOnly = s("f") === "unread";
  const page = Math.max(1, Number(s("page")) || 1);
  const tenant = await getTenant();
  const like = `%${search}%`;
  const rows = (await getDb().execute(sql`
    with t as (
      select thread_id,
             max(created_at) as last_at,
             count(*)::int as count,
             count(*) filter (where direction = 'in' and read_at is null)::int as unread,
             bool_or(direction = 'out' and status = 'sent') as replied
      from inbox_messages
      where tenant_id = ${tenant.id}
      group by thread_id
    ), first as (
      select distinct on (thread_id) thread_id, subject, from_email, from_name
      from inbox_messages where tenant_id = ${tenant.id} and direction = 'in'
      order by thread_id, created_at asc
    ), latest as (
      select distinct on (thread_id) thread_id, left(coalesce(text_body, ''), 160) as preview
      from inbox_messages where tenant_id = ${tenant.id}
      order by thread_id, created_at desc
    )
    select t.thread_id, first.subject, first.from_email, first.from_name, t.last_at, t.count, t.unread, t.replied, latest.preview,
           count(*) over ()::int as total
    from t join first using (thread_id) join latest using (thread_id)
    where (${search} = '' or first.subject ilike ${like} or first.from_email ilike ${like} or first.from_name ilike ${like}
           or exists (select 1 from inbox_messages m where m.thread_id = t.thread_id and m.text_body ilike ${like}))
      and (${!unreadOnly} or t.unread > 0)
    order by t.last_at desc
    limit ${PAGE} offset ${(page - 1) * PAGE}
  `)) as unknown as Row[];
  const total = rows[0]?.total ?? 0;
  const targets = forwardTargets(tenant);
  const href = (p: number) => {
    const u = new URLSearchParams(Object.entries({ q: search, f: unreadOnly ? "unread" : "", page: String(p) }).filter(([, v]) => v && v !== "1"));
    return `/admin/inbox${u.size ? `?${u}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Gelen kutusu</h1>
        <p className="text-sm text-ink-soft">
          {tenant.senderEmail ?? "info@"} adresine gelen e-postalar. Tüm adminler görür ve buradan cevap verebilir; cevap {tenant.senderEmail ?? "gönderen adres"} adresinden gider.
          {" "}
          {targets.length ? <>Gelenler ayrıca şu adres(ler)e iletilir: <b>{targets.join(", ")}</b> (</> : <>İletme adresi yok (</>}
          <Link href="/admin/settings#gelen-kutusu" className="underline">Ayarlar</Link>).
        </p>
      </div>

      <form className="card flex flex-wrap items-end gap-3" method="get">
        <div>
          <label className="label" htmlFor="f-q">Ara</label>
          <input id="f-q" name="q" defaultValue={search} placeholder="gönderen, konu veya metin" className="input !w-72" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="f" value="unread" defaultChecked={unreadOnly} /> Sadece okunmamışlar
        </label>
        <button className="btn">Filtrele</button>
        {(search || unreadOnly) && <Link href="/admin/inbox" className="text-sm underline">Temizle</Link>}
      </form>

      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left">
            <tr>
              <th className="p-3">Gönderen</th>
              <th className="p-3">Konu</th>
              <th className="p-3">Son mesaj</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.thread_id} className={`border-t border-ink/5 align-top ${r.unread ? "bg-amber-50/60" : ""}`}>
                <td className="p-3">
                  <div className={r.unread ? "font-bold" : "font-semibold"}>{r.from_name || r.from_email}</div>
                  {r.from_name && <div className="text-xs text-zinc-500">{r.from_email}</div>}
                </td>
                <td className="p-3">
                  <Link href={`/admin/inbox/${r.thread_id}`} className={`hover:underline ${r.unread ? "font-bold" : ""}`}>
                    {r.subject || "(konu yok)"}
                  </Link>
                  {r.count > 1 && <span className="ml-2 text-xs text-zinc-500">({r.count})</span>}
                  {r.replied && <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800">cevaplandı</span>}
                  {r.unread > 0 && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">yeni</span>}
                  {r.preview && <div className="line-clamp-1 text-xs text-zinc-500">{r.preview}</div>}
                </td>
                <td className="whitespace-nowrap p-3 text-zinc-600">{formatInZone(new Date(r.last_at), "Europe/Berlin")}</td>
                <td className="p-3 text-right">
                  <Link className="btn-secondary px-3 py-1 text-xs" href={`/admin/inbox/${r.thread_id}`}>Aç</Link>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="p-6 text-center text-zinc-500">{search || unreadOnly ? "Eşleşen e-posta yok." : "Henüz gelen e-posta yok."}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {total > PAGE && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-zinc-500">{total} konuşma</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn-secondary px-3 py-1" href={href(page - 1)}>← Önceki</Link>}
            {page * PAGE < total && <Link className="btn-secondary px-3 py-1" href={href(page + 1)}>Sonraki →</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
