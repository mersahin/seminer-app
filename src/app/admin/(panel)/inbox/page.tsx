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
  /** Latest registration with the sender's address (registered participant). */
  reg_name: string | null;
  reg_seminar: string | null;
  reg_count: number;
  /** All of the sender's registrations are cancelled. */
  reg_cancelled: boolean;
  /** Latest automatic calendar answer in the conversation ("Abgesagt" etc.). */
  calendar: "declined" | "accepted" | "tentative" | null;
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
             bool_or(direction = 'out' and status = 'sent') as replied,
             (array_agg(calendar_reply order by created_at desc) filter (where calendar_reply is not null))[1] as calendar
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
    select t.thread_id, first.subject, first.from_email, first.from_name, t.last_at, t.count, t.unread, t.replied, t.calendar, latest.preview,
           reg.name as reg_name, reg.seminar as reg_seminar, coalesce(reg.n, 0)::int as reg_count, coalesce(reg.cancelled, false) as reg_cancelled,
           count(*) over ()::int as total
    from t join first using (thread_id) join latest using (thread_id)
    left join lateral (
      select r.first_name || ' ' || r.last_name as name, s.title as seminar, count(*) over () as n, r.cancelled_at is not null as cancelled
      from registrations r join seminars s on s.id = r.seminar_id
      where r.tenant_id = ${tenant.id} and r.email_normalized = first.from_email
      order by (r.cancelled_at is null) desc, r.created_at desc limit 1
    ) reg on true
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

      {(s("imported") || s("import_error")) && (
        <div className={`card text-sm ${s("import_error") ? "border-l-4 border-l-red-600" : "border-l-4 border-l-green-600"}`}>
          {s("import_error") ||
            `İçe aktarıldı: ${s("imported")} e-posta. Zaten vardı: ${s("dup")}. Başka adrese gittiği için atlandı: ${s("skipped")}.${Number(s("failed")) ? ` Okunamadı: ${s("failed")}.` : ""}`}
        </div>
      )}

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
                  {r.reg_name &&
                    (r.reg_cancelled ? (
                      <div className="mt-1 inline-block rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800" title={`Kaydı iptal: ${r.reg_name} · ${r.reg_seminar}`}>
                        Kaydı iptal
                      </div>
                    ) : (
                      <div className="mt-1 inline-block rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-800" title={`Kayıtlı: ${r.reg_name} · ${r.reg_seminar}`}>
                        Kayıtlı katılımcı{r.reg_count > 1 ? ` (${r.reg_count} seminer)` : ""}
                      </div>
                    ))}
                </td>
                <td className="p-3">
                  <Link href={`/admin/inbox/${r.thread_id}`} className={`hover:underline ${r.unread ? "font-bold" : ""}`}>
                    {r.subject || "(konu yok)"}
                  </Link>
                  {r.count > 1 && <span className="ml-2 text-xs text-zinc-500">({r.count})</span>}
                  {r.calendar && (
                    <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${r.calendar === "declined" ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`} title="Takvim davetine otomatik cevap">
                      {r.calendar === "declined" ? "takvim: reddetti" : r.calendar === "accepted" ? "takvim: kabul" : "takvim: belki"}
                    </span>
                  )}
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

      <details className="card text-sm">
        <summary className="cursor-pointer font-semibold">Eski e-postaları içe aktar (.eml / .mbox)</summary>
        <p className="mt-2 text-ink-soft">
          Gelen kutusu kurulmadan önce gelen e-postaları ekler. Gmail&apos;de e-postayı açıp ⋮ &gt; &quot;Mesajı indir&quot; (.eml) veya Google Takeout ile
          bir etiketi .mbox olarak indirip buraya yükleyin. Yalnızca {tenant.senderEmail ?? "gönderen adres"} adresine gönderilmiş olanlar alınır,
          tarihleri korunur, kimseye iletilmez ve okunmuş sayılır. Aynı e-posta iki kez eklenmez.
        </p>
        <form action="/admin/inbox/import" method="post" encType="multipart/form-data" className="mt-3 flex flex-wrap items-end gap-3">
          <input type="file" name="files" multiple accept=".eml,.mbox,message/rfc822,application/mbox" className="text-sm" required />
          <button className="btn-secondary">İçe aktar</button>
        </form>
      </details>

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
