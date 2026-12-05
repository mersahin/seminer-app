import { and, asc, eq, gt } from "drizzle-orm";
import Link from "next/link";
import { Countdown } from "@/components/Countdown";
import { HouseArt } from "@/components/HouseArt";
import { Reveal } from "@/components/Reveal";
import { getDb } from "@/db";
import { seminars } from "@/db/schema";
import { getTenant } from "@/lib/data";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/site";
import { formatInZone, hoursAgo } from "@/lib/time";

const steps = [
  { n: "01", t: "Ücretsiz kaydolun", d: "Bir dakikalık formu doldurun. Onay e-postası ve takvim davetiniz hemen gelir." },
  { n: "02", t: "Canlı seminere katılın", d: "Seminer günü kişisel linkiniz sizi doğrudan yayına alır. Uzmanlara canlı soru sorun." },
  { n: "03", t: "Kişisel yol haritanız", d: "Seminerin sonunda size özel danışmanınızla ücretsiz bir görüşme planlayın." },
];

const topics = [
  { i: "€", t: "Finansman", d: "Bankalar neye bakar, ne kadar kredi alabilirsiniz, faiz nasıl sabitlenir?" },
  { i: "%", t: "Eigenkapital ve yan masraflar", d: "Grunderwerbsteuer, noter, emlakçı: gerçek maliyeti baştan bilin." },
  { i: "⌂", t: "Doğru ev, doğru bölge", d: "Oturmak mı yatırım mı? Fiyat, kira ve değer artışını birlikte okuyun." },
  { i: "✓", t: "Adım adım süreç", d: "Rezervasyondan tapuya kadar her aşama ve sık yapılan hatalar." },
];

const faq = [
  { q: "Seminer gerçekten ücretsiz mi?", a: "Evet. Katılım ve seminer sonrası ilk danışmanlık görüşmesi ücretsizdir, hiçbir yükümlülük doğurmaz." },
  { q: "Hangi dilde?", a: "Seminerler Türkçe yapılır. Almanca terimleri ve belgeleri tek tek açıklıyoruz." },
  { q: "Almanya dışında yaşıyorum, katılabilir miyim?", a: "Elbette. Seminer online. Saatleri Almanya saatine göre duyuruyoruz, sayfalarımız sizin yerel saatinizi de otomatik gösterir." },
  { q: "Eigenkapital'im yok, yine de anlamlı mı?", a: "Kesinlikle. Seminerde öz sermayesiz ya da az sermayeyle hangi yolların mümkün olduğunu da anlatıyoruz." },
  { q: "Verilerim ne olacak?", a: "Bilgileriniz yalnızca seminer organizasyonu ve size atanan danışmanın sizinle iletişimi için kullanılır. DSGVO'ya uygun, Almanya'daki sunucularda saklanır." },
];

export default async function Home() {
  const tenant = await getTenant();
  const upcoming = await getDb()
    .select()
    .from(seminars)
    .where(and(eq(seminars.tenantId, tenant.id), eq(seminars.status, "published"), eq(seminars.listed, true), gt(seminars.startsAt, hoursAgo(1))))
    .orderBy(asc(seminars.startsAt))
    .limit(6);
  const next = upcoming[0];

  return (
    <main className="overflow-hidden">
      {/* HERO */}
      <section className="relative">
        <div className="pointer-events-none absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full bg-gold/25 blur-3xl animate-drift" />
        <div className="pointer-events-none absolute -right-24 top-40 h-[360px] w-[360px] rounded-full bg-terra/20 blur-3xl animate-drift" style={{ animationDelay: "-6s" }} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-12 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
          <div>
            <p className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-3 py-1 text-xs font-medium uppercase tracking-widest text-ink-soft">
              <span className="pulse-ring h-2 w-2 rounded-full bg-terra" /> Ücretsiz canlı online seminer
            </p>
            <h1 className="font-display animate-fade-up mt-5 text-5xl font-medium leading-[1.02] sm:text-6xl lg:text-7xl" style={{ animationDelay: "0.1s" }}>
              Almanya&apos;da ev sahibi olmak <span className="text-shimmer italic">düşündüğünüzden</span> yakın.
            </h1>
            <p className="animate-fade-up mt-6 max-w-xl text-lg text-ink-soft" style={{ animationDelay: "0.25s" }}>
              Kira ödemek yerine kendi evinize yatırım yapın. 90 dakikalık Türkçe seminerde finansmandan tapuya kadar bilmeniz gereken her şeyi, sorularınızı yanıtlayarak anlatıyoruz.
            </p>
            <div className="animate-fade-up mt-8 flex flex-wrap items-center gap-3" style={{ animationDelay: "0.4s" }}>
              {next ? (
                <Link href={`/s/${next.slug}`} className="btn px-7 py-4 text-lg">
                  Yerimi ayır <span aria-hidden>→</span>
                </Link>
              ) : (
                <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="btn px-7 py-4 text-lg">
                  Yeni tarihleri takip et
                </a>
              )}
              <Link href="#nasil" className="btn-secondary px-6 py-4">Nasıl çalışır?</Link>
            </div>
            <ul className="animate-fade-up mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft" style={{ animationDelay: "0.55s" }}>
              <li>✓ Türkçe</li>
              <li>✓ Canlı soru-cevap</li>
              <li>✓ Kişisel danışman</li>
              <li>✓ Yükümlülük yok</li>
            </ul>
          </div>
          <div className="relative">
            <HouseArt className="w-full text-ink" />
            {next && (
              <div className="animate-fade-up absolute -bottom-6 left-1/2 w-[92%] -translate-x-1/2 rounded-2xl bg-ink p-5 text-cream shadow-2xl sm:w-[80%]" style={{ animationDelay: "0.8s" }}>
                <p className="text-xs uppercase tracking-widest text-gold">Sıradaki seminer</p>
                <p className="font-display mt-1 text-xl leading-snug">{next.title}</p>
                <p className="mt-1 text-sm text-cream/70">{formatInZone(next.startsAt, next.timezone)} · Almanya saati</p>
                <div className="mt-3">
                  <Countdown iso={next.startsAt.toISOString()} tone="dark" />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* STEPS */}
      <section id="nasil" className="mx-auto mt-16 max-w-6xl px-5 py-16">
        <Reveal>
          <p className="text-sm font-semibold uppercase tracking-widest text-terra">Nasıl çalışır</p>
          <h2 className="font-display mt-2 max-w-2xl text-4xl sm:text-5xl">Üç adımda kiracılıktan ev sahipliğine giden yol.</h2>
        </Reveal>
        <div className="relative mt-12 grid gap-6 md:grid-cols-3">
          <div className="absolute left-0 right-0 top-10 hidden h-px bg-gradient-to-r from-transparent via-ink/20 to-transparent md:block" />
          {steps.map((s, i) => (
            <Reveal key={s.n} delay={i * 150} className="card relative">
              <span className="font-display text-5xl text-terra/80">{s.n}</span>
              <h3 className="mt-3 text-xl font-semibold">{s.t}</h3>
              <p className="mt-2 text-ink-soft">{s.d}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* TOPICS */}
      <section className="bg-ink py-20 text-cream">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <p className="text-sm font-semibold uppercase tracking-widest text-gold">Seminerde neler var</p>
            <h2 className="font-display mt-2 max-w-3xl text-4xl sm:text-5xl">Bankaya gitmeden önce bilmeniz gereken her şey.</h2>
          </Reveal>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {topics.map((t, i) => (
              <Reveal key={t.t} delay={i * 120} className="group rounded-2xl border border-cream/10 bg-white/5 p-6 transition hover:-translate-y-1 hover:bg-white/10">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gold/15 font-display text-2xl text-gold transition group-hover:scale-110">{t.i}</div>
                <h3 className="mt-5 text-lg font-semibold">{t.t}</h3>
                <p className="mt-2 text-sm text-cream/70">{t.d}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-14 grid gap-6 rounded-3xl bg-gradient-to-br from-terra to-gold p-8 text-ink sm:grid-cols-[1fr_auto] sm:items-center sm:p-10">
            <div>
              <p className="font-display text-3xl leading-tight sm:text-4xl">“Kira, başkasının kredisini ödemektir.”</p>
              <p className="mt-2 text-ink/70">Seminerde kendi rakamlarınızla kira ve kredi taksiti karşılaştırmasını birlikte yapıyoruz.</p>
            </div>
            {next && (
              <Link href={`/s/${next.slug}`} className="inline-flex items-center justify-center rounded-xl bg-ink px-6 py-4 font-semibold text-cream transition hover:-translate-y-0.5">
                Ücretsiz katıl →
              </Link>
            )}
          </Reveal>
        </div>
      </section>

      {/* UPCOMING */}
      <section id="seminerler" className="mx-auto max-w-6xl px-5 py-20">
        <Reveal>
          <p className="text-sm font-semibold uppercase tracking-widest text-terra">Takvim</p>
          <h2 className="font-display mt-2 text-4xl sm:text-5xl">Yaklaşan seminerler</h2>
        </Reveal>
        {upcoming.length === 0 ? (
          <Reveal className="card mt-8 text-ink-soft">
            Yeni tarihler çok yakında. Duyurular için Instagram&apos;da{" "}
            <a className="font-semibold text-terra underline" href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">{INSTAGRAM_HANDLE}</a>{" "}
            hesabını takip edin.
          </Reveal>
        ) : (
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((s, i) => {
              const d = s.startsAt;
              const day = new Intl.DateTimeFormat("tr-TR", { timeZone: s.timezone, day: "2-digit" }).format(d);
              const mon = new Intl.DateTimeFormat("tr-TR", { timeZone: s.timezone, month: "short" }).format(d);
              const time = new Intl.DateTimeFormat("tr-TR", { timeZone: s.timezone, hour: "2-digit", minute: "2-digit", weekday: "long" }).format(d);
              return (
                <Reveal key={s.id} delay={i * 100}>
                  <Link href={`/s/${s.slug}`} className="card group flex h-full gap-5 transition hover:-translate-y-1 hover:border-terra/40">
                    <div className="flex h-20 w-16 shrink-0 flex-col items-center justify-center rounded-xl bg-sand">
                      <span className="font-display text-3xl leading-none">{day}</span>
                      <span className="text-xs uppercase tracking-wider text-ink-soft">{mon}</span>
                    </div>
                    <div className="flex flex-col">
                      <h3 className="font-semibold leading-snug group-hover:text-terra">{s.title}</h3>
                      <p className="mt-1 text-sm text-ink-soft">{time} · Almanya saati</p>
                      <span className="mt-auto pt-3 text-sm font-semibold text-terra">Kaydol →</span>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        )}
      </section>

      {/* FAQ */}
      <section id="sss" className="mx-auto max-w-3xl px-5 py-10">
        <Reveal>
          <h2 className="font-display text-center text-4xl sm:text-5xl">Sık sorulanlar</h2>
        </Reveal>
        <div className="mt-10 space-y-3">
          {faq.map((f, i) => (
            <Reveal key={f.q} delay={i * 80}>
              <details className="group card cursor-pointer p-0 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex items-center justify-between gap-4 p-5 font-semibold">
                  {f.q}
                  <span className="text-2xl text-terra transition group-open:rotate-45">+</span>
                </summary>
                <p className="px-5 pb-5 text-ink-soft">{f.a}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </section>
    </main>
  );
}
