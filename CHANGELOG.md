# Changelog

Canlıya alınan her değişiklik burada. Tarihler Almanya saatiyle.

## 2026-12-06

- **Danışman silme** (admin ve süper admin): listede ve danışman sayfasında "Sil" + onay penceresi. Kaydı/tıklaması olmayan danışman tamamen silinir (kod tekrar kullanılabilir). Kaydı olan danışman arşivlenir: listeden ve havuzdan çıkar, paylaşılmış linkleri genel seminer linki gibi çalışır, kayıtlıların randevu yönlendirmesi varsayılan randevu linkine gider, geçmiş istatistikler "(silindi)" etiketiyle korunur. İsteğe bağlı: bitmemiş seminerlerdeki kayıtları havuzdaki diğer danışmanlara dağıt. "Silinen danışmanlar" bölümünden geri alınabilir. Migration `0004`.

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
