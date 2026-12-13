import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { consultants, linkClicks, seminars, tenants } from "@/db/schema";
import { createRegistration, syncSeminarConsultants } from "@/lib/registration";
import { seminarChannels, seminarConsultantDaily, seminarConsultantStats } from "@/lib/stats";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("consultant performance stats (Postgres)", () => {
  let db: DB;
  let tenantId: string;
  let seminarId: string;
  let a: string;
  let b: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [{ id: tenantId }] = await db.insert(tenants).values({ slug: "t", name: "T" }).returning();
    [{ id: seminarId }] = await db
      .insert(seminars)
      .values({ tenantId, slug: "s", title: "S", startsAt: new Date(Date.now() + 5 * 86400000), status: "published" })
      .returning();
    [{ id: a }, { id: b }] = await db
      .insert(consultants)
      .values([
        { tenantId, name: "A", code: "a" },
        { tenantId, name: "B", code: "b" },
      ])
      .returning();
    await syncSeminarConsultants(db, tenantId, seminarId);
    const day = (n: number) => new Date(Date.now() - n * 86400000);
    const click = (consultantId: string | null, channel: string | null, createdAt: Date, action = "form") => ({
      tenantId,
      seminarId,
      consultantId,
      linkType: consultantId ? ("consultant" as const) : ("default" as const),
      phase: "before",
      action,
      channel,
      createdAt,
    });
    await db.insert(linkClicks).values([
      click(a, null, day(3)), // before tracking
      click(a, "whatsapp", day(1)),
      click(a, "whatsapp", day(1)),
      click(a, "instagram", day(0)),
      click(a, "instagram", day(0), "info"), // returning visitor: not a click on the form
      click(b, "direct", day(0)),
      click(null, "instagram", day(0)), // general link
    ]);
    await createRegistration(db, { tenantId, seminarId, consultantId: a, input: { firstName: "X", lastName: "Y", email: "x@example.com", channel: "whatsapp" } });
    await createRegistration(db, { tenantId, seminarId, input: { firstName: "P", lastName: "Q", email: "p@example.com", channel: "instagram" } });
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("counts clicks per consultant beside registrations", async () => {
    const stats = await seminarConsultantStats(db, seminarId);
    const sa = stats.find((s) => s.consultantId === a)!;
    expect(sa.linkViews).toBe(4);
    expect(sa.ownRegs).toBe(1);
    expect(stats.find((s) => s.consultantId === b)!.linkViews).toBe(1);
  });

  it("builds a zero-filled daily series per consultant on one day axis", async () => {
    const { days, series } = await seminarConsultantDaily(db, seminarId, "Europe/Berlin", new Date(Date.now() + 5 * 86400000));
    expect(days.length).toBeGreaterThanOrEqual(4);
    expect(series[a].length).toBe(days.length);
    expect(series[b].length).toBe(days.length);
    expect(series[a].reduce((x, p) => x + p.clicks, 0)).toBe(4);
    expect(series[a].reduce((x, p) => x + p.regs, 0)).toBe(1);
    expect(series[a].at(-1)!.day).toBe(days.at(-1));
  });

  it("splits traffic by channel; pool registrants count for the general link", async () => {
    const rows = await seminarChannels(db, seminarId);
    const get = (c: string | null, ch: string | null) => rows.find((r) => r.consultantId === c && r.channel === ch);
    expect(get(a, "whatsapp")).toMatchObject({ clicks: 2, regs: 1 });
    expect(get(a, "instagram")).toMatchObject({ clicks: 1, regs: 0 });
    expect(get(a, null)).toMatchObject({ clicks: 1, regs: 0 });
    expect(get(null, "instagram")).toMatchObject({ clicks: 1, regs: 1 });
  });
});
