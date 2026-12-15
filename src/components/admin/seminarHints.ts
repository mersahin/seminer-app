import type { SlugCheck } from "@/app/admin/actions";
import { describeAfterRedirect, parseAfterRedirect } from "@/lib/after-redirect";

export type Hint = { tone: "error" | "warn" | "ok" | "info"; text: string };
export type Hints = Partial<Record<string, Hint>>;

const isUrl = (v: string) => {
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && (u.hostname.includes(".") || u.hostname === "localhost");
  } catch {
    return false;
  }
};
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

function urlHint(v: string, opts: { empty?: Hint; check?: (u: URL) => Hint | undefined } = {}): Hint | undefined {
  if (!v.trim()) return opts.empty;
  if (!isUrl(v)) return { tone: "error", text: "Geçerli bir link değil. https:// ile başlayan tam adresi yapıştırın." };
  if (v.startsWith("http://") && !v.startsWith("http://localhost")) return { tone: "warn", text: "http:// yerine https:// kullanın; bazı tarayıcılar uyarı gösterir." };
  return opts.check?.(new URL(v));
}

/** Inline hints for every seminar form field, computed as the admin types (no submit needed). */
export function seminarHints(v: Record<string, string>, slug: SlugCheck | null, nowMs: number): Hints {
  const h: Hints = {};
  if (!v.title?.trim()) h.title = { tone: "error", text: "Başlık zorunlu." };

  if (slug && slug.slug) {
    const link = `/s/${slug.willUse ?? slug.slug}`;
    if (slug.takenBy && !slug.auto)
      h.slug = {
        tone: "error",
        text: `“${slug.slug}” zaten “${slug.takenBy}”${slug.archived ? " (arşiv)" : slug.deleted ? " (Silinenlerde; kalıcı silerseniz adres boşalır)" : ""} seminerinde kullanılıyor.${slug.suggestion ? ` Örneğin ${slug.suggestion} yazabilirsiniz.` : ""}`,
      };
    else if (slug.takenBy && slug.auto)
      h.slug = { tone: "warn", text: `“${slug.slug}” dolu (“${slug.takenBy}”). Kaydedince ${slug.willUse} kullanılacak: ${link}` };
    else h.slug = { tone: "ok", text: `${slug.auto ? "Otomatik link" : "Link boş"}: ${link}` };
  } else if (v.slug?.trim() || v.title?.trim()) h.slug = { tone: "info", text: "Link kontrol ediliyor…" };

  const tz = v.timezone?.trim() || "Europe/Berlin";
  let tzOk = true;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    tzOk = false;
    h.timezone = { tone: "error", text: "Geçersiz saat dilimi. Örnek: Europe/Berlin, Europe/Istanbul." };
  }

  if (!v.startsAt) h.startsAt = { tone: "error", text: "Başlangıç zamanı zorunlu." };
  else if (tzOk) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v.startsAt);
    if (m) {
      // approximate (browser offset); exact conversion happens on the server
      const asLocal = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
      const days = (asLocal - nowMs) / 86_400_000;
      if (days < 0) h.startsAt = { tone: "warn", text: "Bu tarih geçmişte. Kayıt sayfası doğrudan 'seminer bitti' aşamasında açılır." };
      else if (days > 365) h.startsAt = { tone: "warn", text: "Bir yıldan daha ileri bir tarih. Yıl doğru mu?" };
    }
  }

  const dur = num(v.durationMinutes ?? "");
  if (Number.isNaN(dur) || dur < 10) h.durationMinutes = { tone: "error", text: "Süre en az 10 dakika olmalı." };
  else if (dur > 600) h.durationMinutes = { tone: "warn", text: "10 saatten uzun. Doğru mu?" };

  h.meetingUrl = urlHint(v.meetingUrl ?? "", {
    empty: { tone: "info", text: "Boş bırakılabilir. Link girilene kadar katılımcılar bekleme sayfasında kalır, sayfa dakikada bir kontrol eder." },
    check: (u) =>
      /zoom\.us|teams\.microsoft|teams\.live|meet\.google|webex|whereby|jit\.si/.test(u.hostname)
        ? undefined
        : { tone: "warn", text: "Bilinen bir toplantı adresi değil (Zoom, Teams, Meet). Link doğru mu?" },
  });

  const open = num(v.meetingOpensBeforeMin ?? "");
  if (Number.isNaN(open) || open < 0) h.meetingOpensBeforeMin = { tone: "error", text: "0 veya daha büyük bir sayı girin." };
  else if (open > 120) h.meetingOpensBeforeMin = { tone: "warn", text: "Giriş 2 saatten önce açılıyor. Doğru mu?" };

  const sw = num(v.bookingSwitchAfterMin ?? "");
  if (Number.isNaN(sw) || sw < 0) h.bookingSwitchAfterMin = { tone: "error", text: "0 veya daha büyük bir sayı girin." };
  else if (!Number.isNaN(dur) && sw > dur) h.bookingSwitchAfterMin = { tone: "warn", text: `Seminer süresinden (${dur} dk) uzun: seminer bitene kadar randevu linkine hiç geçilmez.` };
  else if (sw < 15) h.bookingSwitchAfterMin = { tone: "warn", text: "Çok erken: geç kalanlar toplantı yerine randevu sayfasına düşer." };

  const keep = num(v.bookingKeepHours ?? "");
  if (Number.isNaN(keep) || keep < 0 || keep > 720) h.bookingKeepHours = { tone: "error", text: "0 ile 720 saat arası olmalı." };

  h.defaultBookingUrl = urlHint(v.defaultBookingUrl ?? "", { empty: { tone: "info", text: "Boşsa ayarlardaki varsayılan randevu linki kullanılır." } });
  h.poolFallbackUrl = urlHint(v.poolFallbackUrl ?? "", {
    empty: v.distributionMode === "manual" ? { tone: "warn", text: "Manuel dağıtımda önerilir: danışmanı atanmamış kişiler bu linke gider." } : undefined,
  });
  {
    const raw = (v.afterRedirect ?? "").trim();
    const r = parseAfterRedirect(raw);
    if ("error" in r) h.afterRedirect = { tone: "error", text: "WhatsApp numarası (ör. +49 176 1234567) ya da https:// ile başlayan bir link girin." };
    else if (!raw) h.afterRedirect = { tone: "info", text: "Boş: Ayarlar'daki genel seminer sonrası yönlendirme kullanılır." };
    else if (!/^https?:/i.test(raw)) h.afterRedirect = { tone: "info", text: `${describeAfterRedirect(raw)}: WhatsApp açılır, mesajda seminer ve danışman adı hazır gelir.` };
  }
  if (keep === 0 && !Number.isNaN(keep)) h.bookingKeepHours = { tone: "warn", text: "0: seminer biter bitmez linkler 4. kademeye geçer; gelmeyenlere giden randevu e-postası da oraya düşer." };
  h.whatsappChannelUrl = urlHint(v.whatsappChannelUrl ?? "", {
    check: (u) => (/whatsapp\.com|wa\.me/.test(u.hostname) ? undefined : { tone: "warn", text: "WhatsApp linki değil gibi görünüyor (whatsapp.com/channel/…)." }),
  });
  h.ogImageUrl = urlHint(v.ogImageUrl ?? "", {
    empty: { tone: "info", text: "Boş: başlık ve tarihle otomatik görsel (aşağıda önizleme)." },
    check: (u) => (/\.(jpe?g|png|webp)$/i.test(u.pathname) ? undefined : { tone: "info", text: "Resim linki olmayabilir (.jpg/.png). Önizlemede görünmüyorsa otomatik görsel kullanılır." }),
  });

  if (v.waitingEmailOn === "on") {
    const w = num(v.waitingEmailAfterMin ?? "");
    if (Number.isNaN(w) || w < 0 || w > 120) h.waitingEmailAfterMin = { tone: "error", text: "0 ile 120 dakika arası olmalı (0 = başlangıç anında)." };
  }
  if (v.phoneRequired === "on" && v.askPhone !== "on") h.phoneRequired = { tone: "warn", text: "Telefon zorunluysa 'Telefon sor' da açık olmalı; kaydederken ikisi birlikte açılır." };
  for (const k of Object.keys(h)) if (!h[k]) delete h[k];
  return h;
}

export const blocking = (h: Hints) => Object.entries(h).filter(([, x]) => x?.tone === "error");
