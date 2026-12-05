# Seminer App

Seminer kayıt ve akıllı link yönlendirme uygulaması. Next.js 16 (App Router) · Cloudflare Workers (OpenNext) · Postgres (Neon Frankfurt, Hyperdrive) · Brevo.

## Ne yapar

- **Seminer**: başlık, açıklama, slug, dil (TR/DE), Almanya saatine göre başlangıç, süre, toplantı linki, yönlendirme zamanları, seminere özel form alanları.
- **Danışman linkleri** `/s/{seminer}/{kod}`: kayıt o danışmana yazılır. **Genel link** `/s/{seminer}`: kayıt havuza düşer ve adil dağıtılır.
- **Havuz algoritması**: kapasitesi dolmamış danışmanlar arasında en düşük `toplam kayıt / ağırlık` kazanır (kendi linkinden gelenler de sayılır), eşitlikte en uzun süredir havuzdan kayıt almamış olan. Satır kilidiyle eşzamanlı kayıtlarda da adil.
- **Çift kayıt yok**: aynı e-posta (büyük/küçük harf duyarsız) ikinci kez kayıt olamaz; "zaten kayıtlısınız" denir ve kişisel link yeniden gönderilir.
- **Kişisel link** `/j/{token}`: takvime ekleme (Google, Outlook, .ics) ve link kopyalama.
- **Aşamalı yönlendirme** (`src/lib/phase.ts`):

| Aşama | Kişisel link | Danışman / genel link |
|---|---|---|
| Seminerden X dk öncesine kadar | Bilgi sayfası | Kayıt formu (kayıtlıysa kişisel sayfa) |
| X dk önce → başlangıç + 45 dk | Toplantı | Kayıtlıysa toplantı, değilse hızlı kayıt → toplantı |
| 45. dk → seminer sonu | Danışmanın randevu linki | Danışmanın randevu linki (genel link: varsayılan) |
| Seminer bitti | Danışmanın randevu linki | Bir sonraki yayındaki seminer, yoksa randevu linki |

  Danışmanın randevu linki yoksa seminerin, o da yoksa genel ayarlardaki varsayılan randevu linki kullanılır. Toplantı linki katılımcıya hiçbir zaman doğrudan gösterilmez.
- **E-posta** (Brevo): onay maili + .ics eki, 24 saat ve 1 saat önce hatırlatma (Worker cron, 15 dk'da bir). Brevo webhook ile teslim/açılma durumları.
- **Admin**: seminerler, danışman bazında link açılma / kendi kaydı / havuz / toplantıya giriş / randevu tıklaması / e-posta durumları, kayıt listesi ve arama, yeniden atama, mail tekrar gönderme, silme (DSGVO), CSV dışa aktarma, seminer kopyalama.
- **Danışman silme**: admin ve süper admin silebilir (onay penceresiyle). Kaydı olmayan danışman tamamen silinir; kaydı olan arşivlenir (`consultants.deleted_at`): linkleri genel link gibi çalışır, kayıtlıları varsayılan randevu linkine gider, istatistikler korunur, istenirse bitmemiş seminerlerdeki kayıtları havuza dağıtılır, geri alınabilir.
- **Görsel metrikler**: son 30 gün ve seminer bazında günlük kayıt grafiği (danışman linki / havuz), dönüşüm hunisi (sayfa açılma → kayıt → toplantı → randevu), danışman sıralaması, katılım ve e-posta teslim/açılma oranları. Renkler renk körlüğü testinden geçirildi; tüm grafiklerde üzerine gelince ayrıntı ve tablo görünümü var.
- **Roller**: süper admin (dmn@) admin hesabı açar, kapatır, şifre sıfırlar; her admin kendi şifresini değiştirir.
- **Kısa kişisel kodlar**: `/j/{kod}` 6 karakter (ör. `bakem4`), ezberlenebilir. Link ve form istekleri Workers rate limit ile korunur.
- **Paylaşım önizlemesi**: site, seminer ve danışman linkleri için otomatik markalı OG görseli (WhatsApp vb.); seminere özel görsel URL'si girilebilir.
- **DSGVO temelleri**: zorunlu gizlilik onayı (zaman + versiyon kaydı), isteğe bağlı pazarlama onayı, IP/UA saklanmaz, yalnızca teknik olarak gerekli çerez, Datenschutz ve Impressum taslak sayfaları (hukukçu kontrolü gerekir).
- **Multi-tenant hazırlığı**: tüm tablolarda `tenant_id`; MVP tek firma (`DEFAULT_TENANT_SLUG`).

## Ortamlar

| Ortam | Adres | Worker | Veritabanı |
|---|---|---|---|
| Canlı | https://seminer.almanyada-emlak.com | `seminer-app` | Neon `neondb` (Hyperdrive) |
| Test (demo verili) | https://test.almanyada-emlak.com | `seminer-app-test` (`--env test`) | Neon `seminer_test` |

`almanyada-emlak.de` her host için `.com`'a 301 yönlendirir (`redirect-de/`). Demo veri: `scripts/seed-demo.ts` (yalnızca test DB'de çalışır). Değişiklikler için `CHANGELOG.md`.

## Yerel geliştirme

```bash
npm install
cp .dev.vars.example .env.local   # DATABASE_URL vb.
npm run db:migrate
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='en-az-10-karakter' npm run db:seed
npm run dev                        # http://localhost:3000/admin
TEST_DATABASE_URL=postgres://... npm test
```

Workers ortamında deneme: `cp .dev.vars.example .dev.vars && npm run cf:preview`.

## Canlıya alma (Cloudflare)

1. Neon'da Frankfurt (aws-eu-central-1) projesi aç, connection string al.
2. Migrasyon + admin: `DATABASE_URL=... npm run db:migrate && DATABASE_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:seed`
3. Hyperdrive: `npx wrangler hyperdrive create seminer-db --connection-string="postgres://..."` → çıkan id'yi `wrangler.jsonc` içindeki `hyperdrive` bloğuna yaz.
4. Secret'lar: `npx wrangler secret put AUTH_SECRET` (ve `BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET`, `CRON_SECRET`).
5. `wrangler.jsonc` → `vars.APP_URL` = canlı adres; domain için `routes` / custom domain ekle.
6. `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run cf:deploy`
7. Brevo: gönderici domaini doğrula (SPF/DKIM/DMARC), Ayarlar sayfasında gönderici e-postasını gir, transactional webhook URL'si: `{APP_URL}/api/brevo/webhook?secret={BREVO_WEBHOOK_SECRET}`.
