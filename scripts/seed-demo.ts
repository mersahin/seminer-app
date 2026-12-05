/**
 * Fills a database with realistic demo data (consultants, seminars, registrations, clicks, emails).
 * NEVER run against production.
 *   NODE_USE_ENV_PROXY=1 DATABASE_URL=<test db> npx tsx scripts/seed-demo.ts
 */
import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import * as s from "../src/db/schema";
import { personalCode } from "../src/lib/tokens";

const url = process.env.DATABASE_URL!;
if (!/seminer_test|localhost|127\.0\.0\.1/.test(url) && process.env.FORCE !== "1") {
  throw new Error("Refusing to seed demo data into a non-test database");
}
const db = drizzle(neon(url), { schema: s });

const first = ["Ayşe", "Mehmet", "Fatma", "Ali", "Zeynep", "Mustafa", "Elif", "Hasan", "Emine", "Hüseyin", "Merve", "Burak", "Selin", "Emre", "Derya", "Kerem", "Büşra", "Okan", "Gamze", "Serkan", "Leyla", "Murat", "Esra", "Tolga", "Nur", "Cem", "Hatice", "Volkan", "Sibel", "Yusuf"];
const last = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Aydın", "Öztürk", "Arslan", "Doğan", "Kılıç", "Aslan", "Koç", "Kurt", "Özdemir", "Polat", "Erdem", "Güneş", "Tekin", "Acar"];
const cities = ["Köln", "Düsseldorf", "Berlin", "Hamburg", "München", "Frankfurt", "Stuttgart", "Duisburg", "Essen", "Dortmund", "Wien", "İstanbul"];
const tzs = ["Europe/Berlin", "Europe/Berlin", "Europe/Berlin", "Europe/Berlin", "Europe/Istanbul", "Europe/Vienna", "Europe/Zurich"];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const usedTok = new Set<string>();
const tok = () => {
  let t = personalCode();
  while (usedTok.has(t)) t = personalCode();
  usedTok.add(t);
  return t;
};
const slug = (x: string) => x.toLowerCase().replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u").replace(/[^a-z0-9]+/g, "-");
const DAY = 86400000;

async function main() {
  const [tenant] = await db.select().from(s.tenants).where(eq(s.tenants.slug, "default"));
  if (!tenant) throw new Error("run neon-setup first");
  await db.update(s.tenants).set({ name: "Almanya'da Emlak", defaultBookingUrl: "https://calendly.com/almanyada-emlak/danisma" }).where(eq(s.tenants.id, tenant.id));
  await db.delete(s.seminars).where(eq(s.seminars.tenantId, tenant.id));
  await db.delete(s.consultants).where(eq(s.consultants.tenantId, tenant.id));

  const names = new Set<string>();
  while (names.size < 16) names.add(`${pick(first)} ${pick(last)}`);
  const consultants = await db
    .insert(s.consultants)
    .values(
      [...names].map((n, i) => ({
        tenantId: tenant.id,
        name: n,
        code: slug(n.split(" ")[0]) + (i + 1),
        email: `${slug(n).replace(/-/g, ".")}@example.com`,
        bookingUrl: i % 4 === 3 ? null : `https://calendly.com/demo-${slug(n)}`,
        weight: i % 5 === 0 ? 2 : 1,
        active: i !== 15,
      })),
    )
    .returning();

  const now = Date.now();
  const at20 = (offsetDays: number) => {
    const d = new Date(now + offsetDays * DAY);
    d.setUTCHours(19, 0, 0, 0); // 20:00 Berlin (winter)
    return d;
  };
  const seminarDefs = [
    { title: "Almanya'da İlk Evinizi Alırken Bilmeniz Gerekenler", off: -21, n: 140 },
    { title: "Kredi ile Ev Almak: Bankalar Neye Bakıyor?", off: -7, n: 180 },
    { title: "Kiradan Ev Sahipliğine: Hesaplı Geçiş Rehberi", off: 0.002, n: 95, minutesFromNow: 5 },
    { title: "Yatırım Amaçlı Daire: Getiri ve Vergi", off: 4, n: 120 },
    { title: "Almanya'da Emlak Semineri – Aralık", off: 16, n: 210 },
    { title: "Türkiye'deki Mülkü Satıp Almanya'da Ev Almak", off: 30, n: 40 },
    { title: "Eigenkapital olmadan ev alınır mı?", off: 45, n: 12, status: "draft" as const },
  ];
  for (const def of seminarDefs) {
    const startsAt = def.minutesFromNow ? new Date(now + def.minutesFromNow * 60000) : at20(def.off);
    const [sem] = await db
      .insert(s.seminars)
      .values({
        tenantId: tenant.id,
        slug: slug(def.title).replace(/-+$/, "").slice(0, 50),
        title: def.title,
        description:
          "Uzman danışmanlarımızla canlı online seminer: süreç, finansman, vergiler ve sık yapılan hatalar. Soru-cevap bölümü dahil, katılım ücretsiz.",
        startsAt,
        durationMinutes: 90,
        meetingUrl: "https://zoom.us/j/0000000000",
        formFields: [
          { key: "sehir", label: "Yaşadığınız şehir", type: "text", required: false },
          { key: "hedef", label: "Hedefiniz", type: "select", required: true, options: ["Oturmak için ev", "Yatırım", "Henüz araştırıyorum"] },
        ],
        status: def.status ?? "published",
      })
      .returning();
    await db.insert(s.seminarConsultants).values(consultants.filter((c) => c.active).map((c) => ({ seminarId: sem.id, consultantId: c.id, capacity: c.weight === 2 ? null : 40 })));

    const regs: (typeof s.registrations.$inferInsert)[] = [];
    const used = new Set<string>();
    for (let i = 0; i < def.n; i++) {
      const fn = pick(first), ln = pick(last);
      let email = `${slug(fn)}.${slug(ln)}${Math.floor(Math.random() * 999)}@example.com`;
      while (used.has(email)) email = `x${email}`;
      used.add(email);
      const own = Math.random() < 0.62;
      const c = own ? consultants[Math.floor(Math.pow(Math.random(), 1.6) * 15)] : consultants[i % 15];
      const created = new Date(startsAt.getTime() - Math.random() * 18 * DAY);
      regs.push({
        tenantId: tenant.id,
        seminarId: sem.id,
        consultantId: c.id,
        source: own ? "consultant_link" : "pool",
        firstName: fn,
        lastName: ln,
        email,
        emailNormalized: email,
        phone: Math.random() < 0.7 ? `+49 15${Math.floor(10000000 + Math.random() * 89999999)}` : null,
        answers: { sehir: pick(cities), hedef: pick(["Oturmak için ev", "Yatırım", "Henüz araştırıyorum"]) },
        timezone: pick(tzs),
        token: tok(),
        consentPrivacyAt: created,
        consentVersion: "2026-12-05",
        marketingConsent: Math.random() < 0.4,
        createdAt: created > new Date() ? new Date() : created,
      });
    }
    const inserted = [];
    for (let i = 0; i < regs.length; i += 100) inserted.push(...(await db.insert(s.registrations).values(regs.slice(i, i + 100)).returning()));

    const past = startsAt.getTime() < now;
    const clicks: (typeof s.linkClicks.$inferInsert)[] = [];
    const mails: (typeof s.emailMessages.$inferInsert)[] = [];
    for (const r of inserted) {
      const views = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < views; k++) clicks.push({ tenantId: tenant.id, seminarId: sem.id, consultantId: r.source === "consultant_link" ? r.consultantId : null, linkType: r.source === "consultant_link" ? "consultant" : "default", phase: "before", action: "form", createdAt: r.createdAt });
      if (past && Math.random() < 0.58) clicks.push({ tenantId: tenant.id, seminarId: sem.id, consultantId: r.consultantId, registrationId: r.id, linkType: "personal", phase: "live", action: "meeting", createdAt: startsAt });
      if (past && Math.random() < 0.21) clicks.push({ tenantId: tenant.id, seminarId: sem.id, consultantId: r.consultantId, registrationId: r.id, linkType: "personal", phase: "booking", action: "booking", createdAt: new Date(startsAt.getTime() + 50 * 60000) });
      const roll = Math.random();
      mails.push({
        tenantId: tenant.id,
        registrationId: r.id,
        kind: "confirmation",
        status: roll < 0.02 ? "hard_bounce" : roll < 0.55 ? "opened" : "delivered",
        sentAt: r.createdAt,
        deliveredAt: roll < 0.02 ? null : r.createdAt,
        openedAt: roll >= 0.02 && roll < 0.55 ? r.createdAt : null,
      });
    }
    for (let i = 0; i < clicks.length; i += 200) await db.insert(s.linkClicks).values(clicks.slice(i, i + 200));
    for (let i = 0; i < mails.length; i += 200) await db.insert(s.emailMessages).values(mails.slice(i, i + 200));
    console.log(`${def.title}: ${inserted.length} regs, ${clicks.length} clicks`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
