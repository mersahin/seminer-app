/**
 * Deliverability check for the sender domain (Ayarlar page): without Brevo's DKIM signature and a
 * domain that lists Brevo, mailbox providers put our emails in spam. Read via DNS-over-HTTPS.
 */
export type DnsCheck = { id: "domain" | "brevo_code" | "dkim" | "spf" | "dmarc"; ok: boolean; warn?: boolean; label: string; detail: string };

type DohAnswer = { type: number; data: string };

async function lookup(name: string, type: "TXT" | "CNAME", fetcher: typeof fetch): Promise<string[]> {
  const res = await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`DNS ${res.status}`);
  const body = (await res.json()) as { Answer?: DohAnswer[] };
  const want = type === "TXT" ? 16 : 5;
  return (body.Answer ?? []).filter((a) => a.type === want).map((a) => a.data.replace(/^"|"$/g, "").replace(/"\s*"/g, ""));
}

/** Domains that are free mailboxes: Brevo can never authenticate them, mail from them is spam-prone. */
const FREEMAIL = /^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|gmx|web|t-online|aol)\./i;

export async function checkSenderDomain(senderEmail: string | null, appDomain: string | null, fetcher: typeof fetch = fetch): Promise<DnsCheck[]> {
  const domain = senderEmail?.split("@")[1]?.toLowerCase() ?? "";
  if (!domain) return [{ id: "domain", ok: false, label: "Gönderen adresi", detail: "Gönderen e-posta adresi girilmemiş." }];
  const checks: DnsCheck[] = [];
  // "seminer.almanyada-emlak.com" -> "almanyada-emlak.com" for the suggested address
  const root = appDomain && appDomain.split(".").length > 2 ? appDomain.split(".").slice(-2).join(".") : appDomain;
  const own = !appDomain || domain === appDomain || appDomain.endsWith(`.${domain}`);
  checks.push(
    FREEMAIL.test(domain)
      ? { id: "domain", ok: false, label: "Gönderen alan adı", detail: `${domain} ücretsiz bir e-posta servisi; buradan gönderilen e-postalar spam'e düşer. Kendi alan adınızdan bir adres kullanın (ör. seminer@${root ?? "alanadiniz.com"}).` }
      : { id: "domain", ok: own, warn: !own, label: "Gönderen alan adı", detail: own ? `${domain}: sitenin alan adıyla aynı.` : `${domain}, sitenin alan adından (${appDomain}) farklı. Mümkünse seminer@${root} gibi bir adres kullanın.` },
  );
  try {
    const [rootTxt, dk1, dk2, mailDk, dmarc] = await Promise.all([
      lookup(domain, "TXT", fetcher),
      lookup(`brevo1._domainkey.${domain}`, "CNAME", fetcher),
      lookup(`brevo2._domainkey.${domain}`, "CNAME", fetcher),
      lookup(`mail._domainkey.${domain}`, "TXT", fetcher),
      lookup(`_dmarc.${domain}`, "TXT", fetcher),
    ]);
    const code = rootTxt.some((t) => /^brevo-code:/i.test(t) || /^sendinblue-code:/i.test(t));
    checks.push({ id: "brevo_code", ok: code, label: "Brevo doğrulama kodu (TXT)", detail: code ? "Var." : `Yok: Brevo > Senders, Domains > Domains > ${domain} > Authenticate adımındaki brevo-code TXT kaydını ekleyin.` });
    const dkim = (dk1.length > 0 && dk2.length > 0) || mailDk.some((t) => /p=/.test(t));
    checks.push({ id: "dkim", ok: dkim, label: "DKIM imzası (Brevo)", detail: dkim ? "Var: e-postalar alan adınız adına imzalanıyor." : "Yok: e-postalar imzasız gider ve spam'e düşer. brevo1._domainkey ve brevo2._domainkey CNAME kayıtlarını ekleyin (Cloudflare'da proxy kapalı)." });
    const spf = rootTxt.find((t) => /^v=spf1/i.test(t));
    const spfBrevo = !!spf && /spf\.brevo\.com|spf\.sendinblue\.com/i.test(spf);
    checks.push({ id: "spf", ok: spfBrevo || dkim, warn: !spfBrevo, label: "SPF", detail: spf ? (spfBrevo ? "Brevo dahil." : `Brevo yok (${spf}). DKIM varsa zorunlu değil, ama include:spf.brevo.com eklemek iyi olur.`) : "SPF kaydı yok." });
    const dm = dmarc.find((t) => /^v=DMARC1/i.test(t));
    checks.push({ id: "dmarc", ok: !!dm, label: "DMARC", detail: dm ? dm : "Yok: _dmarc TXT kaydı ekleyin, ör. v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com" });
  } catch {
    checks.push({ id: "dkim", ok: false, warn: true, label: "DNS sorgusu", detail: "DNS kayıtları şu an okunamadı. Sayfayı yenileyin." });
  }
  return checks;
}
