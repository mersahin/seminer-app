import type { ChannelRow } from "@/lib/stats";
import { channelLabel } from "@/lib/channel";

const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);
const n = (v: number) => v.toLocaleString("tr-TR");

/** Where visitors came from (WhatsApp, Instagram …): page opens and registrations per channel, all links. */
export function ChannelBreakdown({ rows }: { rows: ChannelRow[] }) {
  const map = new Map<string, { channel: string | null; clicks: number; regs: number }>();
  for (const r of rows) {
    const k = r.channel ?? "";
    const cur = map.get(k) ?? { channel: r.channel, clicks: 0, regs: 0 };
    cur.clicks += r.clicks;
    cur.regs += r.regs;
    map.set(k, cur);
  }
  // Measured channels first (largest first), "before tracking" last.
  const list = [...map.values()].sort((a, b) => (a.channel == null ? 1 : 0) - (b.channel == null ? 1 : 0) || b.clicks - a.clicks || b.regs - a.regs);
  const measured = list.filter((c) => c.channel != null);
  const max = Math.max(1, ...list.map((c) => c.clicks));
  return (
    <section className="card space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Trafik kanalları</h2>
        <p className="text-sm text-ink-soft">Kayıt sayfasını açanlar hangi uygulamadan geldi (tüm linkler)</p>
      </div>
      {measured.length === 0 ? (
        <p className="py-4 text-sm text-ink-soft">
          Kanal ölçümü 13 Aralık 2026&apos;dan itibaren yapılıyor; bu seminer için henüz ölçülmüş tıklama yok.
        </p>
      ) : null}
      {list.length > 0 && (
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-xs text-ink-soft">
            <tr>
              <th className="py-1 font-normal">Kanal</th>
              <th className="hidden py-1 font-normal sm:table-cell" />
              <th className="py-1 text-right font-normal">Tıklama</th>
              <th className="py-1 text-right font-normal">Kayıt</th>
              <th className="py-1 text-right font-normal">Oran</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => {
              const conv = pct(c.regs, c.clicks);
              return (
                <tr key={c.channel ?? "-"} className={`border-t border-ink/5 ${c.channel == null ? "text-ink-soft" : ""}`}>
                  <td className="py-1.5 pr-2">{channelLabel(c.channel)}</td>
                  <td className="hidden w-1/2 py-1.5 pr-3 sm:table-cell">
                    <div className="h-2.5 rounded-r-[4px] bg-ink/30" style={{ width: `${Math.max(c.clicks ? 1.5 : 0, (c.clicks / max) * 100)}%` }} />
                  </td>
                  <td className="py-1.5 text-right">{n(c.clicks)}</td>
                  <td className="py-1.5 text-right">{n(c.regs)}</td>
                  <td className="py-1.5 text-right text-ink-soft">{conv == null || c.channel == null ? "–" : `%${conv}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-ink-soft">
        Instagram, Facebook, TikTok ve LinkedIn uygulama içi tarayıcıdan tanınır. WhatsApp linkleri telefonun normal tarayıcısında açtığı için çoğu zaman &quot;Doğrudan / bilinmiyor&quot; görünür; kesin ölçüm için linkin sonuna kanal etiketi eklenebilir: <code>?k=wa</code> (WhatsApp), <code>?k=ig</code> (Instagram), <code>?k=fb</code>, <code>?k=tt</code>, <code>?k=yt</code>, <code>?k=mail</code>. &quot;Ölçüm öncesi&quot; = kanal kaydı başlamadan önceki tıklama ve kayıtlar.
      </p>
    </section>
  );
}
