# Seminer App

Seminer kayıt ve akıllı link yönlendirme uygulaması. Next.js 16 (App Router) · Cloudflare Workers (OpenNext) · Postgres (Neon Frankfurt, Hyperdrive) · Brevo.

## Ne yapar

- **Seminer**: başlık, açıklama, slug, dil (TR/DE), Almanya saatine göre başlangıç, süre, toplantı linki, yönlendirme zamanları, seminere özel form alanları.
- **Danışman linkleri** `/s/{seminer}/{kod}`: kayıt o danışmana yazılır. **Genel link** `/s/{seminer}`: kayıt havuza düşer ve adil dağıtılır.
- **Havuz algoritması**: kapasitesi dolmamış danışmanlar arasında en düşük `toplam kayıt / ağırlık` kazanır (kendi linkinden gelenler de sayılır), eşitlikte en uzun süredir havuzdan kayıt almamış olan. Satır kilidiyle eşzamanlı kayıtlarda da adil.
- **Dağıtım modu (seminer bazında)**: *Otomatik* (yukarıdaki adil dağıtım) veya *Manuel*: genel linkten gelenler atanmamış kalır, admin seminer sayfasında "Atanmamış" filtresiyle seçip istediği danışmana toplu atar (veya havuza geri alır).
- **Havuz yedek linki** (`seminars.pool_fallback_url`): danışmanı olmayanlar (atanmamış, silinmiş danışman, genel link) randevu aşamasında buraya yönlenir, ör. koordinatörün WhatsApp linki. Boşsa seminerin / genel varsayılan randevu linki.
- **Çift kayıt yok**: aynı e-posta (büyük/küçük harf duyarsız) ikinci kez kayıt olamaz; "zaten kayıtlısınız" denir ve kişisel link yeniden gönderilir.
- **Kişisel link** `/j/{token}`: takvime ekleme (Google, Outlook, .ics) ve link kopyalama.
- **Aşamalı yönlendirme** (`src/lib/phase.ts`):

| Aşama | Kişisel link | Danışman / genel link |
|---|---|---|
| Seminerden X dk öncesine kadar | Bilgi sayfası | Kayıt formu (kayıtlıysa kişisel sayfa) |
| X dk önce → başlangıç + 45 dk | Toplantı | Kayıtlıysa toplantı, değilse hızlı kayıt → toplantı |
| 45. dk → seminer sonu | Danışmanın randevu linki | Danışmanın randevu linki (genel link: varsayılan) |
| Seminer sonu → + randevu süresi (`seminars.booking_keep_minutes`, varsayılan 30 saat; eski seminerler 24 saat) | Danışmanın randevu linki | Danışmanın randevu linki (genel link: varsayılan) |
| Randevu süresi doldu (4. kademe) | Seminer sonrası yönlendirme (`seminars.after_redirect`, yoksa `tenants.after_redirect`: WhatsApp numarası → wa.me + hazır mesaj (seminer, danışman, ad, kod), ya da link; `src/lib/after-redirect.ts`, tıklama `after_redirect`); yoksa WhatsApp kanalı, yoksa randevu linki | Seminer sonrası yönlendirme (hazır mesajda seminer + danışman); yoksa WhatsApp kanalı, yoksa bir sonraki yayındaki seminer, o da yoksa randevu linki |

  Link önizleme botları (WhatsApp, Telegram, iMessage, Facebook …, `src/lib/bots.ts`) hiçbir aşamada yönlendirilmez ve tıklama sayılmaz; paylaşım etiketleri (`src/lib/seo.ts`, `htmlLimitedBots: /.*/`) her zaman `<head>` içinde.
  Randevu linki sırası (`src/lib/booking.ts` `resolveBooking`): **seminere özel danışman linki** (`seminar_consultants.booking_url`, seminer sayfasındaki "Randevu linkleri" tablosu veya danışman sayfası) → danışmanın varsayılan linki (`consultants.booking_url`) → seminerin varsayılanı → genel ayarlardaki varsayılan. Randevu linki her tıklamada veritabanından okunur: panelde değiştirilen link, daha önce paylaşılmış tüm linklerde hemen geçerli olur. Toplantı linki katılımcıya hiçbir zaman doğrudan gösterilmez.
- **E-posta serisi** (Brevo, Worker cron 15 dk'da bir, `src/lib/reminders.ts`): onay maili (.ics eki, seminerde WhatsApp kanal linki girildiyse "kanala katıl" kutusu), sonra hatırlatma takvimi (`src/lib/reminders.ts`; yerleşik **5 gün, 3 gün, 1 gün, 1 saat önce**; varsayılan `tenants.reminder_steps`, seminere özel `seminars.reminder_steps`, null = bir üst seviye; eklenen adımlar `reminder_x<id>` türünde ve kendi şablonuyla), toplantı açılınca "Başlıyoruz". Katılmayanlara (toplantı tıklaması olmayan kayıtlılar): başlangıçtan X dk sonra "Sizi bekliyoruz" (`seminars.waiting_email_after_min`, null = kapalı) ve seminer bitince randevu linkli "Sizi göremedik" (`seminars.missed_email_enabled`). Hatırlatma zamanından sonra kayıt olan o hatırlatmayı almaz; geç kalan cron/deploy için tolerans penceresi var. Brevo webhook ile teslim/açılma durumları. Şablonlar (`src/lib/email-templates.ts`): her e-posta `{ subject, html, off? }`; çözüm sırası seminere özel (`seminars.email_templates[kind]`) → varsayılan (`tenants.email_templates["tr:kind"]`) → yerleşik. Panelde **E-postalar** (varsayılanlar) ve seminer sayfasında **E-postalar** (seminere özel), HTML editörü + canlı önizleme + "Bana test gönder". Çerçeve ve yasal alt satır sabit. Yeni bir e-posta türü `TEMPLATE_KINDS` + `defaultTemplate` ile eklenir. Katılımcı e-postalarının altına **alt bilgi** şablonu (`footer`: `{whatsapp_box}` + `{unsubscribe_links}`) eklenir. **Abonelikten çıkma** (`src/lib/unsubscribe.ts`, `email_preferences` tablosu, adres başına): kategoriler `reminders`, `followup`, `updates` veya `all`; link `/abonelik/<kayıt-id>.<HMAC>` (AUTH_SECRET ile imzalı), tek tık `POST /api/unsubscribe/<token>` (List-Unsubscribe başlığı). Gönderilen her e-postanın konusu ve HTML'i `email_messages` içinde saklanır; panelde **Gönderilenler** (`/admin/emails/sent`). Ayarlar sayfasındaki **e-posta teslim kontrolü** (`src/lib/maildns.ts`) gönderen alan adının Brevo kodu, DKIM, SPF, DMARC kayıtlarını DNS'ten okur.
- **Gerçek randevu takibi (Calendly)** (`src/lib/calendly.ts`, migration 0016): calendly.com randevu linkine yönlendirirken `utm_content=<kayıt id>` (+ `utm_source=seminer`) eklenir; Calendly bunu invitee `tracking` alanına koyar. `POST /api/calendly/webhook` (imza `Calendly-Webhook-Signature`, anahtar `CALENDLY_WEBHOOK_SIGNING_KEY`) `invitee.created` / `invitee.canceled` olaylarını kayda yazar (`registrations.appointment_booked_at`, `appointment_starts_at`, `appointment_cancelled_at`; ertelemede iptal sayılmaz). Eşleşme önce utm_content, yoksa e-postanın en son kaydı. Seminer sayfasında "Randevu alan" kartı ve satırda "randevu aldı", lead sayfası ve zaman çizelgesinde, CSV'de "Termin gebucht". Kurulum (Calendly Standard paket + yönetici token'ı): `CALENDLY_TOKEN=... APP_URL=... npx tsx scripts/calendly-webhook.ts`, çıkan anahtarı `wrangler secret put CALENDLY_WEBHOOK_SIGNING_KEY`. Anahtar yoksa uç nokta 404 ve kart gizli.
- **WhatsApp hatırlatma** (şimdilik yarı otomatik): kayıt formunda ayrı, isteğe bağlı WhatsApp onayı (`registrations.whatsapp_consent`). Seminer > **WhatsApp listesi**: yalnızca onay verenler, aşama seçimi (kayıt sonrası, 5g, 3g, 1g, 1s, başlıyor), "WhatsApp'ta aç" butonu hazır mesaj + kişisel linkle açılır; CSV dışa aktarma. Otomatik gönderim (WhatsApp Business API) sonraki adım.
- **Admin menüsü** (`src/components/admin/AdminNav.tsx`): altı bölüm: Seminerler, Danışmanlar, Leadler, Gelen kutusu, E-postalar (Şablonlar, Gönderilenler), Yönetim (Ayarlar; süper admin için Adminler, Sistem durumu, Yedekler). Alt sayfası olan bölümler ikinci satırda sekme gösterir. Sağda Yenilikler, Siteyi gör, Çıkış. Telefonda (lg altı) hepsi **Menü** düğmesinin altında gruplu açılır. Yeni sayfa eklerken `SECTIONS` listesine ekleyin.
- **Yenilikler sayfası** (`/admin/changelog`): `CHANGELOG.md` build sırasında gömülür (`scripts/gen-changelog.mjs`, npm pre-script'leri) ve panelde Türkçe tarihlerle gösterilir.
- **Admin**: seminerler, danışman bazında link açılma / kendi kaydı / havuz / toplantıya giriş / randevu tıklaması / e-posta durumları, kayıt listesi ve arama, yeniden atama, mail tekrar gönderme, silme (DSGVO), CSV dışa aktarma, seminer kopyalama.
- **Danışman silme**: admin ve süper admin silebilir (onay penceresiyle). Kaydı olmayan danışman tamamen silinir; kaydı olan arşivlenir (`consultants.deleted_at`): linkleri genel link gibi çalışır, kayıtlıları varsayılan randevu linkine gider, istatistikler korunur, istenirse bitmemiş seminerlerdeki kayıtları havuza dağıtılır, geri alınabilir.
- **Seminer hazırlık kontrolü** (`src/lib/readiness.ts`, kart seminer sayfasının üstünde): seminer bitene kadar yayında mı, toplantı linki, danışman randevu linkleri/varsayılan link, danışman e-postaları, atanmamış kayıtlar, 4. kademe, son e-postası ulaşmayanlar, kalan e-postalar için SMTP2GO limiti ve Turnstile kontrol edilir; her uyarıda düzeltme linki. Saf fonksiyon, testi `tests/readiness.test.ts`.
- **Danışman performansı ve trafik kanalları** (`src/components/admin/charts/ConsultantPerformance.tsx`, `ChannelBreakdown.tsx`, `src/lib/stats.ts`): seminer sayfasındaki sıralamada kayıt, tıklama (danışman linkiyle form açılışı) ve form oranı; satıra gelince/dokununca günlük tıklama + kayıt çizgi grafiği ve son 7 gün karşılaştırması. Kanal (`link_clicks.channel`, `registrations.channel`, migration 0010) `src/lib/channel.ts` ile istekten türetilir: link etiketi `?k=` / `?src=` / `?utm_source=` → uygulama içi tarayıcı (user agent) → yönlendiren site → `direct`. Kayıt formu kanalı gizli `_ch` alanıyla taşır. Yalnızca kanal adı saklanır (UA, IP, referrer saklanmaz); `null` = ölçüm öncesi.
- **Admin listeleri** (`src/components/admin/ListTools.tsx`): `Pager` (50'şerli, `?page=`), `SummaryChips` (özet sayılar, tıklanınca filtre), `parsePage`. Tablolar `.admin-ui` altında kompakt (`globals.css`). Yeni listelerde bunları kullan.
- **Danışman sayfası** (`/admin/consultants/{id}`): danışmanla gelen herkes (kendi linki / havuz / admin etiketli), seminer bazlı özet, katılım ve randevu tıklaması; seminer, kaynak, kayıt tarihi, katılım ve aramaya göre filtre (`?s=&src=&from=&to=&att=&q=`). Seminer sayfası `?c={danışmanId}` ile kayıt listesini danışmana göre süzer. Silinen danışmanın sayfası salt okunur açılır.
- **Leadler** (`/admin/leads`, `src/lib/leads.ts`, salt okunur, migration yok): kayıtlar `registrations.email_normalized` ile kişiye toplanır. Liste: ilk geliş (danışman linki / genel link → atanan), seminer ve katılım sayısı, son kayıt, izinler (en son kaydın tercihi + `email_preferences`); filtre `?q=&consent=contact|email|whatsapp|none&att=joined|absent|booked&c=&s=&repeat=1`. Lead sayfası `/admin/leads/{herhangi bir kayıt id}` (URL'de e-posta yok): tüm kayıtlar ve `link_clicks`, `email_messages`, `audit_log` (entity registration), `inbox_messages` birleşik zaman çizelgesi; aynı telefonla başka adresten kayıt uyarısı. Sorgular sırayla çalışır (Workers eşzamanlılık sınırı).
- **Lead takibi** (`src/lib/lead-followup.ts`, migration 0017): `lead_followups` (adres başına durum + `follow_up_on` Berlin günü) ve `lead_notes` (iç notlar, yazar etiketi). Lead sayfasında Takip kartı (server action'lar `leads/[id]/actions.ts`, işlem kaydı `lead.followup` / `lead.note`, not metni loglanmaz), Leadler'de sütun, `?st=` ve `?due=1` filtresi, "Aranacak" sayısı. Kaydı kalmayan adreslerin takip/not satırları retention cron'unda silinir.
- **Seminer silme** (`src/lib/seminar-delete.ts`): listede satır başı kutularla toplu seçim ("Verisi olmayanları seç" kısayolu) veya satırdaki / detay sayfasındaki "Sil". Kaydı ve link tıklaması olmayan seminer tamamen silinir (slug boşalır). Verisi olan seminer "Silinenler"e taşınır (`seminars.status = 'deleted'`, migration yok): linkleri ve kişisel linkleri 404, hatırlatma gitmez, listede ve istatistiklerde görünmez, kayıtlar durur; "geri al" önceki durumuna döner (işlem kaydındaki `prevStatus`). Kayıtlarıyla kalıcı silmek için onay penceresinde "kalıcı sil" işaretlenip **SİL** yazılır (sunucu da kontrol eder). Her silme `seminar.delete` / `seminar.purge`, geri alma `seminar.restore` olarak işlem kaydına yazılır.
- **Görsel metrikler**: son 30 gün ve seminer bazında günlük kayıt grafiği (danışman linki / havuz), dönüşüm hunisi (sayfa açılma → kayıt → toplantı → randevu), danışman sıralaması, katılım ve e-posta teslim/açılma oranları. Renkler renk körlüğü testinden geçirildi; tüm grafiklerde üzerine gelince ayrıntı ve tablo görünümü var.
- **Roller**: süper admin (dmn@) admin hesabı açar, kapatır, şifre sıfırlar; her admin kendi şifresini değiştirir.
- **Kısa kişisel kodlar**: `/j/{kod}` 6 karakter (ör. `bakem4`), ezberlenebilir. Link ve form istekleri Workers rate limit ile korunur.
- **Paylaşım önizlemesi**: site, seminer ve danışman linkleri için otomatik markalı OG görseli (WhatsApp vb.); seminere özel görsel URL'si girilebilir.
- **DSGVO temelleri**: zorunlu gizlilik onayı (zaman + versiyon kaydı, danışmanla paylaşım dahil), isteğe bağlı tek kutu: ekibin kayıt sonrası e-posta/telefon/WhatsApp ile iletişimi + hatırlatmalar (`registrations.contact_consent`, `marketing_consent`, `whatsapp_consent`), IP/UA saklanmaz, yalnızca teknik olarak gerekli çerez, Datenschutz, Impressum ve Erstinformation (§ 15 VersVermV, `src/lib/legal.ts`) sayfaları (hukukçu kontrolü önerilir).
- **İşlem kaydı (audit log) ve sistem durumu**: tüm admin hareketleri (giriş/başarısız giriş, seminer/danışman/ayar değişikliği, kayıt silme/taşıma, CSV dışa aktarma, admin hesapları), yeni kayıtlar, bot/limit engelleri, uygulama hataları ve zamanlanmış işler `audit_log` tablosunda; süper admin için **Yönetim > Sistem durumu** sayfası (`/admin/logs`) (filtreler + canlı sağlık paneli). Ayrıntı için aşağıdaki "İzleme ve operasyon".
- **Multi-tenant hazırlığı**: tüm tablolarda `tenant_id`; MVP tek firma (`DEFAULT_TENANT_SLUG`).

## Ortamlar

| Ortam | Adres | Worker | Veritabanı |
|---|---|---|---|
| Canlı | https://seminer.almanyada-emlak.com | `seminer-app` | Neon `neondb` (Hyperdrive) |
| Test (demo verili) | https://test.almanyada-emlak.com | `seminer-app-test` (`--env test`) | Neon `seminer_test` |

`almanyada-emlak.de` her host için `.com`'a 301 yönlendirir (`redirect-de/`). Demo veri: `scripts/seed-demo.ts` (yalnızca test DB'de çalışır). Değişiklikler için `CHANGELOG.md`.

## İzleme ve operasyon

| Parça | Nerede | Ne yapar |
|---|---|---|
| Yapılandırılmış log | `src/lib/log.ts`, Cloudflare > Workers > Logs | Her satır JSON (`level`, `msg`, `requestId` = cf-ray, ...). E-postalar maskelenir, kişisel link token'ı loglanmaz. |
| Hata takibi | `src/instrumentation.ts` | Next.js'in yakaladığı her sunucu hatası → log + `audit_log` (`system.error`). |
| İşlem kaydı | `src/lib/audit.ts`, `audit_log` | Kim, ne, ne zaman. IP yerine aylık değişen anahtarla HMAC özeti, ülke kodu. 12 ay sonra silinir. |
| Sağlık uç noktası | `GET /api/health` | `{ ok, db.ms, version }`, DB yoksa 503. |
| Ops kontrolleri | `src/lib/ops.ts`, cron `*/15` | DB gecikmesi, **DB depolama limiti** (`NEON_STORAGE_LIMIT_MB`, varsayılan 512 = Neon free) ve bağlantı sayısı, cron nabzı, başarısız/geri dönen e-postalar, SMTP2GO kotası, 15 dk'daki hatalar, başarısız giriş patlaması, 24 saat içinde başlayan seminerde toplantı/randevu linki eksikliği, **yedek kapalı / 9 saatten eski**. Açık sorunlar tüm adminlere her sayfada kırmızı/sarı bantla gösterilir. |
| Alarm e-postası | `worker.ts` (`ALERTS` send_email) | Cloudflare Email Routing üzerinden (Brevo'dan bağımsız). Alıcı: aktif süper adminler (Email Routing'de doğrulanmış adres olmalı). Aynı sorun 6 saatte bir tekrar, düzelince "Düzeldi" e-postası. |
| Günlük özet | cron `0 5 * * *` | Son 24 saat: kayıt, tıklama, e-posta, hata, giriş, dışa aktarma. |
| Uptime | `uptime/` (Worker `seminer-uptime`, 5 dk) | Uygulamadan bağımsız; canlı sağlık, ana sayfa, admin girişi, test ve marka sitesini yoklar. `/api/health` içindeki `cronAgeMin` 40 dk'yı geçerse (zamanlayıcı durdu) de alarm verir. 2 ardışık hatada alarm + düzelince haber. Alıcılar: KV `alert_to`. |
| Yedek | cron `30 */4 * * *` → R2 `seminer-backups/db/YYYY-MM-DD/HHMMSSZ.json.gz` (test: `seminer-backups-test`) | Tüm `public` tablolarının tutarlı (REPEATABLE READ) gzip JSON kopyası. Yükleme sonrası geri okunur: SHA-256 + satır sayıları doğrulanır, uyuşmazsa alarm. Her yedek 30 gün, her ayın ilki 12 ay saklanır. **Admin > Yedekler**: liste, indir (işlem kaydına yazılır), şimdi yedek al. |

**Yedekten geri yükleme** (önce hep yeni bir veritabanına/branch'e, kontrol ettikten sonra geçiş):
1. *Son saatler*: Neon konsolu > Branches > Restore ile istenen dakikaya yeni branch aç (Neon free planında geri dönüş penceresi kısa, birkaç saat).
2. *Daha eski*: Admin > Yedekler'den (veya R2'den) `.json.gz` indir, boş bir veritabanına yükle:
   `DATABASE_URL=postgres://... npx tsx scripts/restore-backup.ts seminer-2026-12-12-063000Z.json.gz` (önce migration'ları çalıştırır, dolu tabloya yazmayı reddeder; `--wipe --yes` ile önce boşaltır, hepsi tek transaction).
3. Kontrol sonrası Hyperdrive'ı yeni veritabanına çevir: `npx wrangler hyperdrive update <id> --connection-string=...`.
Geri yükleme `tests/backup.db.test.ts` içinde gerçek Postgres'te birebir karşılaştırmayla test ediliyor.

**Uptime Worker kurulumu** (bir kez): `npx wrangler kv namespace create seminer-uptime-state` → id'yi hem `wrangler.jsonc` (`UPTIME_STATE`) hem `uptime/wrangler.jsonc` (`STATE`) içine yaz; `npx wrangler r2 bucket create seminer-backups --location weur` (ve `seminer-backups-test`); `cd uptime && npx wrangler deploy`.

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

### Uçtan uca testler (Playwright)

```bash
createdb seminer_e2e                       # Postgres 16, yerel
npm run build
E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/seminer_e2e npm run e2e
npm run e2e:report                         # HTML raporu
```

- `e2e/setup-db.ts` test veritabanını her çalıştırmada sıfırlar (yalnızca adında `e2e`/`test` geçen yerel DB'lerde çalışır), migration'ları uygular, kiracı + admin oluşturur.
- `e2e/fake-brevo.mjs` Brevo API'sinin yerine geçer (`BREVO_API_URL`): gönderilen her e-postayı saklar, testler içerik, link ve `.ics` ekini oradan okur. Toplantı/randevu linkleri de bu sunucudaki `/stub/...` sayfalarına gider.
- Zaman: sunucu tarafında seminer başlangıcı "şimdi"ye göre yerleştirilir (ör. 50 dk önce başlamış = randevu aşaması), hatırlatmalar için kayıt tarihi geriye alınır ve cron uç noktası çağrılır. Tarayıcıda `page.clock` ile cihaz saati yanlış ayarlanıp geri sayımın sunucu saatini kullandığı doğrulanır.
- CI: `.github/workflows/ci.yml` > `e2e` işi her PR'da çalışır, rapor artifact olarak yüklenir.

## Gelen kutusu (info@)

Cloudflare > almanyada-emlak.com > Email Routing > Routing rules: `info@` kuralı **Send to a Worker → seminer-app**. `worker.ts` (`email` handler) maili `/api/cron/inbound`'a gönderir (panelde `/admin/inbox`), sonra Ayarlar > Gelen kutusu'ndaki adreslere `forward` eder (adresler Email Routing'de doğrulanmış olmalı; son liste `UPTIME_STATE` KV'de `inbound_forward_to` olarak saklanır, uygulama çökse de iletme sürer). Panelden cevaplar diğer e-postalarla aynı servisle (`MAIL_PROVIDER`, şu an SMTP2GO) gönderen adresten, `In-Reply-To`/`References` ile gider. Gönderen adres bir kayıtla eşleşirse konuşmada katılımcı ve seminer gösterilir. Eski e-postalar `/admin/inbox` > "Eski e-postaları içe aktar" ile .eml/.mbox olarak eklenir (yalnızca info@'ya gidenler, tarih korunur, iletilmez). Saklama: konuşmanın son mesajından 12 ay sonra cron siler (Datenschutz 7).

## Canlıya alma (Cloudflare)

1. Neon'da Frankfurt (aws-eu-central-1) projesi aç, connection string al.
2. Migrasyon + admin: `DATABASE_URL=... npm run db:migrate && DATABASE_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:seed`
3. Hyperdrive: `npx wrangler hyperdrive create seminer-db --connection-string="postgres://..."` → çıkan id'yi `wrangler.jsonc` içindeki `hyperdrive` bloğuna yaz.
4. Secret'lar: `npx wrangler secret put AUTH_SECRET` (ve `BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET`, `CRON_SECRET`).
5. `wrangler.jsonc` → `vars.APP_URL` = canlı adres; domain için `routes` / custom domain ekle.
6. `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run cf:deploy`
7. Brevo: gönderici domaini doğrula (SPF/DKIM/DMARC), Ayarlar sayfasında gönderici e-postasını gir, transactional webhook URL'si: `{APP_URL}/api/brevo/webhook?secret={BREVO_WEBHOOK_SECRET}`.
8. Gönderim servisi (`src/lib/mail-transport.ts`): `MAIL_PROVIDER` = `brevo` (varsayılan) | `smtp2go` (secret `SMTP2GO_API_KEY`, `SMTP2GO_API_URL` varsayılan AB uç noktası) | `cloudflare` (`send_email` binding `MAILER`, alan adı Cloudflare Email Sending'de onaylı olmalı). Seçilen servis hata verirse Brevo yedek. Brevo linkleri kendi takip alan adına çevirir (kapatılamaz); Outlook bunu spam işareti sayar. Teslim/iade/spam durumları webhook ile işlenir: Brevo `{APP_URL}/api/brevo/webhook?secret={BREVO_WEBHOOK_SECRET}`, SMTP2GO (Settings > Webhooks, JSON veya form, olaylar delivered/bounce/spam/reject) `{APP_URL}/api/smtp2go/webhook?secret={SMTP2GO_WEBHOOK_SECRET}`; eşleşme SMTP2GO `email_id` ile. Plan limiti: `SMTP2GO_MONTHLY_LIMIT` (varsayılan 1000) ve `SMTP2GO_DAILY_LIMIT` (varsayılan 200, 0 = sınırsız); limite 5 kala gönderim Brevo'ya geçer, %80'de admin uyarısı (ops cron).
