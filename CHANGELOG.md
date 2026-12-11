# Changelog

Canlıya alınan her değişiklik burada. Tarihler Almanya saatiyle.

## 2026-12-11

- **Danışmana yeni katılımcı bildirimi**: biri danışmanın kendi linkiyle kayıt olunca ya da havuzdan (otomatik veya yönetici elle) bir danışmana atanınca, danışmana kısa bir e-posta gider: katılımcının adı, nasıl geldiği, iletişim izni ve WhatsApp durumu. E-posta ve telefon yalnızca iletişim izni veren katılımcılar için gösterilir. Toplu atamada danışman başına tek özet e-posta; aynı danışmana tekrar atama yeni e-posta göndermez. Şablon "E-postalar" sayfasında (varsayılan veya seminere özel, HTML editörüyle) düzenlenebilir ve kapatılabilir; yer tutucular `{consultant}`, `{name}`, `{count}`, `{title}`, `{date}`, `{link}`, `{via}`, `{participants}`, `{consent_note}`. Danışmanın e-postası boşsa bildirim gitmez; Danışmanlar listesinde "e-posta yok" uyarısı çıkar.
- **Hatırlatma takvimi (genel + seminere özel)**: "E-postalar" sayfasında otomatik hatırlatmaların listesi: kaçıncı hatırlatma, seminerden ne kadar önce (dakika/saat/gün), şablonuna tek tıkla geçiş. Adım eklenebilir (en fazla 10), kaldırılabilir, zamanı değiştirilebilir; eklenen her adımın kendi e-posta şablonu olur. Seminerin "E-postalar" sayfasında "Bu seminere özel takvim" seçilirse o seminer kendi takvimini kullanır (tüm hatırlatmalar kaldırılarak kapatılabilir), seçilmezse varsayılan takvim geçerli. Liste, o seminer için her e-postanın gideceği tarih ve saati de gösteriyor. Yerleşik takvim: 5 gün, 3 gün, 1 gün, 1 saat önce.
- **E-posta şablonları (HTML editörü, varsayılan + seminere özel)**: menüde "E-postalar". Katılımcılara giden tüm e-postalar (onay, 5/3/1 gün ve 1 saat hatırlatmaları, "Başlıyoruz", "Sizi bekliyoruz", "Sizi göremedik") için Türkçe ve Almanca **varsayılan şablon**; seminer sayfasındaki "E-postalar" ile her e-posta **yalnızca o seminer için** ayrıca düzenlenebilir (seminere özel şablon varsayılanın önüne geçer, kaldırınca varsayılana döner). Editörde görsel mod (kalın, italik, başlık, liste, link, buton), HTML kodu modu ve örnek kişiyle **canlı önizleme** (masaüstü/mobil). Yer tutucular: `{name}`, `{title}`, `{date}`, `{date_box}`, `{link}`, `{consultant}`, `{whatsapp_box}` ve diğerleri. "Bana test gönder" ekrandaki metni kaydetmeden size yollar. İsteğe bağlı e-postalar (hatırlatmalar) varsayılanda veya seminer bazında kapatılabilir. Çerçeve ve Impressum/Datenschutz/Erstinformation satırı her e-postaya otomatik eklenir. Seminer kopyalanınca seminere özel şablonlar da gelir.
- **E-posta teslim kontrolü (spam)**: Ayarlar sayfası gönderen alan adının DNS kayıtlarını okuyup Brevo doğrulama kodu, DKIM imzası, SPF ve DMARC durumunu gösteriyor. E-postaların spam'e düşme sebebi: gönderen adres Brevo'da doğrulanmamış bir alan adındaydı.
- **WhatsApp link önizlemesi**: kayıt linkleri, danışman linkleri ve kişisel linkler WhatsApp, Telegram, iMessage, Facebook gibi uygulamalarda başlık, açıklama ("X sizi davet ediyor · Ücretsiz online seminer · tarih") ve görselle görünür. Önizleme botları artık toplantıya/randevuya yönlendirilmiyor (önceden seminer sırasında paylaşılan linkte Zoom'un önizlemesi çıkıyordu) ve tıklama istatistiğine sayılmıyor. Kişisel link önizlemesinde kişisel veri yok.
- **Seminer sonrası yönlendirme**: seminer bittikten sonra linkler ayarlanabilir süre boyunca (varsayılan 24 saat, seminer formunda "Seminer sonrası ve WhatsApp kanalı") danışmanın randevu linkine gitmeye devam eder; gelmeyenlere giden e-postalardaki linkler de. Süre dolunca tüm linkler (danışman, genel ve kişisel) seminerin WhatsApp kanalına, o yoksa Ayarlar'daki genel WhatsApp kanalına gider. Seminer sayfasındaki yönlendirme takviminde bu saat görünür.
- **Datenschutz yenilendi**: Türkçe özet kaldırıldı; amaçlar ve hukuki dayanaklar ayrı ayrı (kayıt, danışman ataması ve ücretsiz ön görüşme, kayıt sonrası iletişim, güvenlik, yasal yükümlülükler), zorunlu alanlar, alıcılar, üçüncü ülke aktarımı, saklama süreleri, itiraz hakkı (Art. 21) ve şikâyet hakkı.
- **Kayıt sonrası iletişim izni**: isteğe bağlı kutu artık "… und sein Team kayıttan sonra benimle e-posta, telefon veya WhatsApp üzerinden iletişime geçebilir" diyor ve ayrı saklanıyor (CSV'de "Kontakt erlaubt"). İsim Ayarlar'da değiştirilebilir (boşsa yetkili kişi + "und sein Team"). Zorunlu kutu, verilerin atanan danışmanla paylaşılmasını açıkça içeriyor. Onay metni sürümü 2026-12-11.
- **Erstinformation sayfası**: Impressum gibi `/erstinformation` (statü, izinler, Vermittlerregister, katılım payları, ücretlendirme, şikâyet ve tahkim). Altbilgide, Impressum'da ve e-postaların alt satırında linki var. Metin Impressum bilgilerinden otomatik oluşur, Ayarlar'dan tamamen değiştirilebilir.

- **Akıllı seminer formu**: uyarılar artık Kaydet'e basmadan, yazarken ilgili alanın hemen altında çıkıyor. Slug: dolu mu, boş mu, sadece başlık yazılınca hangi linkin kullanılacağı ("test dolu, kaydedince test-5 kullanılacak"). Linkler (geçersiz, http, bilinen toplantı adresi mi, WhatsApp linki mi), süre, randevu geçişi süreden uzun mu, geçmiş tarih, saat dilimi, manuel dağıtımda yedek link önerisi, telefon zorunlu. Hatalı alan varken Kaydet göndermez, imleci o alana götürür.
- **Paylaşım görseli önizlemesi**: WhatsApp/Instagram/Facebook görseli başlık ve tarih yazılırken, kaydetmeden önce formda oluşup görünüyor.
- **Başlangıç tarihi için hızlı seçimler**: seminer formunda tarih alanının altında tek tıkla Bugün, Yarın, −1 gün, +1 gün, Haftaya (+7), +14 gün, +1 ay ve saat için Sabah 10:00, Öğle 13:00, Akşam 19:00, Akşam 20:00, 21:00. Seçilen tarih altında "20 Mart 2027 Cumartesi 20:00" gibi okunur şekilde görünür.

## 2026-12-10

- **Düzeltme: seminer detay sayfası açılmıyor, "Kaydediliyor…" takılı kalıyordu**: Cloudflare üzerinde veritabanına aynı anda bağlantı sayısından fazla sorgu gidince fazlası hiç cevap almıyor, istek asılı kalıyordu (detay sayfası 7 sorgu atıyor). Artık sorgular boş bağlantı bekliyor; test ortamında 8 eşzamanlı sorguyla doğrulandı. /api/health?parallel=N ile ölçülebiliyor.
- **Formlar asla silinmez**: seminer formu ve kayıt formu yazdıklarınızı tarayıcıda taslak olarak tutuyor. Hata, çökme, bağlantı kopması ya da sayfa yenilense de açınca "Kaydedilmemiş son girdileriniz geri yüklendi" yazar ve her şey yerinde olur. Başarılı kayıttan sonra taslak silinir; "Taslağı sil" ile elle atılabilir.
- **Seminer şablonu**: seminer sayfasındaki "Kopyala (şablon)" ve listedeki "kopyala" bağlantısı, o seminerin tüm bilgileriyle (açıklama, linkler, dağıtım, hatırlatmalar, form alanları) dolu yeni seminer formunu açar. Başlığı/tarihi değiştirip kaydedersiniz; slug otomatik, durum taslak.
- **Kayıt formunda iki onay kutusu**: WhatsApp hatırlatması ve gelecek seminer e-postaları için ayrı ayrı olan iki isteğe bağlı kutu tek kutuda birleşti. Zorunlu gizlilik onayı DSGVO gereği ayrı kalıyor. WhatsApp onayı yine yalnızca telefon girilmişse saklanıyor; WhatsApp listesi aynı şekilde çalışıyor. Datenschutz metni buna göre güncellendi.
- **Düzeltme: seminer kaydedilirken ham veritabanı hatası ve form silinmesi**: daha önce kullanılmış bir bağlantı adresiyle (slug, ör. `persembetest`) seminer kaydedilince panel "Failed query: insert into seminars ..." gösteriyor ve formu siliyordu. Artık adres önceden kontrol ediliyor: "“persembetest” zaten “Persembe Test” seminerinde kullanılıyor, örneğin persembetest-2 yazın" uyarısı çıkıyor; Slug alanı boş bırakılırsa boş bir adres otomatik seçiliyor. Beklenmeyen veritabanı hatalarında hata türüne göre Türkçe mesaj gösteriliyor, form hiç silinmiyor, gerçek hata (kod, kısıt, sütun; parametreler olmadan) Kayıtlar sayfasına "hata" seviyesinde işleniyor. Canlıdaki girdiyle birebir e2e testi eklendi.
- **Uçtan uca testler (Playwright)**: 65 test gerçek tarayıcıda, gerçek veritabanıyla uygulamanın tamamını sınıyor: kayıt formu, havuz dağıtımı, manuel atama, kişisel link geri sayımı ve otomatik yönlendirme, randevu linki yedekleri, saat dilimleri, tüm e-postalar (içerik, linkler, .ics eki; e-posta tarayıcıda açılıp içindeki butona tıklanarak geri sayım → toplantı → randevu akışı), hatırlatma serisi, admin paneli, DSGVO temelleri, mobil görünüm. E-postalar test ortamında sahte bir Brevo kutusuna düşer ve oradan kontrol edilir. Her PR'da GitHub Actions'ta otomatik çalışır.
- **Düzeltme: admin formlarında hata olunca yazılanlar silinmiyor**: seminer, danışman, ayarlar ve yeni admin formunda sunucu hata verdiğinde (ör. "Bu slug zaten kullanılıyor") girilen tüm bilgiler kayboluyordu. Artık yerinde kalıyor.
- **Düzeltme: aynı danışman kodu / seminer slug'ı uyarısı**: aynı kodla ikinci danışman eklenince anlaşılır uyarı yerine ham veritabanı hatası (sorgu ve parametreleriyle) görünüyordu. Artık "Bu kod başka bir danışmanda kullanılıyor" uyarısı çıkıyor; beklenmeyen hatalarda panelde SQL hiç gösterilmiyor.
- **Düzeltme: yanlış şifreden sonra e-posta alanı boşalıyordu**: giriş ekranında e-posta artık yerinde kalıyor.

## 2026-12-07

- **Kişisel linkte geri sayım ve otomatik yönlendirme**: kayıtlı kişi linkine seminerden önce tıklarsa büyük bir geri sayım görür (gün/saat/dakika/saniye, sekme başlığında da). Giriş açıldığında (seminere özel "X dk önce" ayarı) sayfa kendiliğinden toplantı linkine geçer; tıklama yine kayda düşer. Saat, cihaz saati yanlış olsa da sunucu saatine göre sayar; izleyicinin kendi saat dilimi de gösterilir. Toplantı linki henüz girilmemişse sayfa dakikada bir kontrol eder.

## 2026-12-06

- **Yenilikler sayfası**: admin menüsünde "Yenilikler". Bu değişiklik listesi artık panelde de görünüyor.
- **Manuel havuz dağıtımı** (seminer bazında): seminer formunda "Otomatik / Manuel" seçimi. Manuelde genel linkten gelen kayıtlar atanmamış kalır; seminer sayfasında "Atanmamış" filtresi, kutularla seçip istediğin danışmana **toplu atama** ya da havuza geri alma.
- **Havuz yedek linki**: danışmanı olmayanlar (atanmamış kayıtlar, genel link) randevu aşamasında seminerde girilen linke gider, ör. Betül'ün WhatsApp linki.
- **Randevu linkleri her an değiştirilebilir**: yönlendirme her tıklamada güncel linki okur, daha önce dağıtılmış linkler de yeni adrese gider (doğrulandı, README'ye yazıldı).
- **E-posta serisi**: onay e-postası (takvim dosyası + WhatsApp kanal linki), ardından **5 gün, 3 gün, 1 gün ve 1 saat önce** her biri farklı konu ve içerikle hatırlatma, başlarken "Şimdi katıl". Seminer sayfasında gönderim takvimi görünür.
- **Katılmayanlara otomatik e-posta**: seminer başladıktan X dk sonra (varsayılan 10, seminer bazında açılıp kapatılabilir) toplantıya girmemiş kayıtlılara **"Sizi bekliyoruz"** e-postası, katılma butonuyla. Seminer bitince hâlâ katılmamış olanlara **"Sizi göremedik"** e-postası, ücretsiz randevu butonuyla. Kayıt listesinde "Katılmayanlar" filtresi ve "katıldı" etiketi.
- **WhatsApp hatırlatma listesi**: kayıt formunda isteğe bağlı "WhatsApp ile hatırlatma" onayı (Datenschutz güncellendi). Seminer > WhatsApp listesi: yalnızca onay verenler, aşamaya göre hazır mesajlı "WhatsApp'ta aç" butonu ve CSV. Migration `0006`.
- **Danışman silme** (admin ve süper admin): listede ve danışman sayfasında "Sil" + onay penceresi. Kaydı/tıklaması olmayan danışman tamamen silinir (kod tekrar kullanılabilir). Kaydı olan danışman arşivlenir: listeden ve havuzdan çıkar, paylaşılmış linkleri genel seminer linki gibi çalışır, kayıtlıların randevu yönlendirmesi varsayılan randevu linkine gider, geçmiş istatistikler "(silindi)" etiketiyle korunur. İsteğe bağlı: bitmemiş seminerlerdeki kayıtları havuzdaki diğer danışmanlara dağıt. "Silinen danışmanlar" bölümünden geri alınabilir. Migration `0004`.
- **Profesyonel izleme altyapısı** (#15):
  - **İşlem kaydı (audit log)**: tüm admin hareketleri, yeni/tekrar kayıtlar, bot ve limit engelleri, CSV dışa aktarma, hatalar ve zamanlanmış işler kayıt altında. DSGVO: e-postalar maskeli, IP yerine özet, 12 ay saklama.
  - **Admin > Kayıtlar** sayfası (süper admin): filtrelenebilir kayıt listesi + canlı sistem durumu (DB, son cron, son yedek, hatalar, e-posta).
  - **Yapılandırılmış JSON log** (Cloudflare Workers Logs), istek kimliği, sürüm numarası `/api/health`'te.
  - **Hata takibi**: her sunucu hatası loga ve kayıtlara düşer.
  - **Alarm e-postaları** (Cloudflare Email Routing, Brevo'dan bağımsız): DB, cron, e-posta hataları, hata patlaması, başarısız giriş saldırısı, toplantı linki eksik seminer. Tekrarsız, düzelince haber.
  - **Günlük özet e-postası** her sabah.
  - **Bağımsız uptime Worker'ı** (5 dk'da bir canlı, test ve marka sitesi).
  - **Gece yedeği** R2'ye (30 gün) + Neon point-in-time restore notları.
  - Migration `0005` (audit_log, ops_state).

## 2026-12-05

- **Bot koruması (Cloudflare Turnstile)**: kayıt formu ve sunucu doğrulaması hazır; `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET` tanımlanınca devreye girer (test ortamında test anahtarlarıyla açık). Datenschutz'a not eklendi.
- **"Başlıyoruz" e-postası**: toplantı linki açıldığında (varsayılan 15 dk önce) kayıtlılara "Şimdi katıl" butonlu e-posta; e-posta butonu marka rengine çekildi; e-posta testleri.
- **Catch-all e-posta**: almanyada-emlak.com ve .de'deki her adres yöneticinin gelen kutusuna yönlenir (#4).
- **Seminer tarihi gizli**: seminerler varsayılan olarak ana sayfada listelenmiyor (tarih ve geri sayım görünmez). Admin formunda "Ana sayfada duyur" kutusu; linkler her durumda çalışır.
- **Görsel metrikler** (admin): günlük kayıt grafiği, dönüşüm hunisi, danışman sıralaması, katılım ve e-posta oran kartları, seminer listesinde kayıt çubukları.
- **Süper admin rolü**: admin hesabı açma, kapatma, şifre sıfırlama. Seed betikleri mevcut şifreleri artık değiştirmiyor.
- **Paylaşım önizlemeleri**: markalı OG görselleri, seminere özel görsel.
- **DSGVO saklama süresi**: cron, seminerden 12 ay sonra kayıtları, 90 gün sonra tıklama kayıtlarını siler (#11). Admin şifre değiştirme (#9).
- **almanyada-emlak.de** → `.com` yönlendirmesi.
- **Admin UX**: marka başlığı, KPI kartları, kayıt arama, seminer kopyalama, katılım oranı.
- **Yeni tasarım**: animasyonlu ana sayfa, seminer ve bilet sayfaları; 6 karakterlik kısa kişisel kodlar; rate limit; özel alan adları (`seminer.` ve `test.almanyada-emlak.com`); demo verili test ortamı.
- **Impressum / Datenschutz**: firma bilgileri dmn-finanz.de'den; arayüz ve e-postalarda yalnızca "Almanya'da Emlak" markası.
- **Altyapı**: Hyperdrive, istek anında tenant verisi, Neon HTTPS kurulum betiği, GitHub Actions deploy iş akışı.
- **MVP**: kayıt, danışman linkleri, adil havuz dağıtımı, aşamalı yönlendirme, Brevo e-posta + ICS, admin paneli.
