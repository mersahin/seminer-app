import { getDb } from "@/db";
import { requireSuperadmin } from "@/lib/auth";
import { backupBucket, KEEP_ALL_DAYS, listAllBackups } from "@/lib/backup-store";
import { getState } from "@/lib/ops";
import { formatInZone } from "@/lib/time";
import { BackupNowButton } from "./BackupNowButton";

export const metadata = { title: "Yedekler" };

export default async function BackupsPage() {
  await requireSuperadmin();
  const db = getDb();
  const bucket = backupBucket();
  const [list, lastError] = await Promise.all([bucket ? listAllBackups(bucket).catch(() => null) : null, getState(db, "backup.lastError")]);
  const last = list?.[0];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Veritabanı yedekleri</h1>

      <section className="card space-y-3 text-sm">
        {!bucket ? (
          <p className="font-semibold text-red-700">Bu ortamda yedek deposu (R2) bağlı değil: otomatik yedek alınmıyor.</p>
        ) : (
          <>
            <p>
              Son yedek: <strong>{last ? formatInZone(last.uploaded, "Europe/Berlin") : "henüz yok"}</strong>
              {last?.customMetadata?.rows && ` · ${last.customMetadata.rows} satır`}
              {list && ` · depoda ${list.length} yedek`}
            </p>
            {lastError && (!last || lastError.updatedAt > last.uploaded) && (
              <p className="text-red-700">Son deneme başarısız ({formatInZone(lastError.updatedAt, "Europe/Berlin")}): {String(lastError.value.message ?? "")}</p>
            )}
            <BackupNowButton />
          </>
        )}
        <ul className="list-disc space-y-1 pl-5 text-zinc-600">
          <li>Her 4 saatte bir tüm tabloların tam kopyası alınır, şifreli Cloudflare R2 deposuna yazılır ve hemen geri okunup doğrulanır (sağlama toplamı + satır sayıları).</li>
          <li>Her yedek {KEEP_ALL_DAYS} gün, her ayın ilk yedeği 12 ay saklanır.</li>
          <li>Yedek alınamazsa ya da 9 saatten eski kalırsa yöneticilere e-posta gider ve admin panelinde uyarı çıkar.</li>
          <li>Ayrıca Neon&apos;un kendi geri dönüş (point-in-time restore) özelliği var: son saatlere dakika hassasiyetinde dönülebilir.</li>
          <li>Geri yükleme: <code>scripts/restore-backup.ts</code> (README &gt; Yedekten geri yükleme).</li>
        </ul>
      </section>

      {list && list.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-zinc-500">
              <tr>
                <th className="p-3">Zaman</th>
                <th className="p-3">Boyut</th>
                <th className="p-3">Satır</th>
                <th className="p-3">Tetikleyen</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 60).map((o) => (
                <tr key={o.key} className="border-t border-zinc-100">
                  <td className="p-3">{formatInZone(o.uploaded, "Europe/Berlin")}</td>
                  <td className="p-3">{(o.size / 1024).toFixed(0)} KB</td>
                  <td className="p-3">{o.customMetadata?.rows ?? "—"}</td>
                  <td className="p-3">{o.customMetadata?.reason === "manual" ? "Elle" : "Otomatik"}</td>
                  <td className="p-3">
                    <a className="underline" href={`/admin/backups/download?key=${encodeURIComponent(o.key)}`}>İndir</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-zinc-500">İndirilen dosyalar katılımcıların kişisel verilerini içerir: güvenli yerde saklayın. Her indirme işlem kaydına yazılır.</p>
    </div>
  );
}
