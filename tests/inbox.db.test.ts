import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type DB } from "@/db";
import { adminUsers, inboxMessages, tenants } from "@/db/schema";
import { parseAddressList, parseInbound, replyReferences, replySubject, sendInboxReply, storeInbound } from "@/lib/inbox";

const mail = (h: Record<string, string>, body = "Merhaba,\nev almak istiyorum.") =>
  Object.entries(h)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\r\n") + `\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n`;

describe("inbox helpers", () => {
  it("parses sender, ids and body; envelope fills gaps", async () => {
    const p = await parseInbound(mail({ From: '"Ali Veli" <Ali@Example.com>', To: "info@almanyada-emlak.com", Subject: "Soru", "Message-ID": "<abc@x>" }), {
      to: "info@almanyada-emlak.com",
    });
    expect(p).toMatchObject({ fromEmail: "ali@example.com", fromName: "Ali Veli", messageId: "abc@x", subject: "Soru", toEmail: "info@almanyada-emlak.com" });
    expect(p.textBody).toContain("ev almak");
    const q = await parseInbound(mail({ Subject: "x" }), { from: "bounce@y.de", to: "info@a.de" });
    expect(q.fromEmail).toBe("bounce@y.de");
  });

  it("builds reply subject and references", () => {
    expect(replySubject("Soru")).toBe("Re: Soru");
    expect(replySubject("AW: Frage")).toBe("AW: Frage");
    expect(replyReferences({ references: "<a@x> <b@x>", messageId: "c@x" })).toBe("<a@x> <b@x> <c@x>");
    expect(replyReferences({ references: null, messageId: null })).toBeNull();
  });

  it("cleans the forward address list", () => {
    expect(parseAddressList(" A@b.de, c@d.de;a@b.de nope ")).toEqual(["a@b.de", "c@d.de"]);
  });
});

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("inbox store, threading, reply (Postgres)", () => {
  let db: DB;
  let tenant: typeof tenants.$inferSelect;
  let adminId: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [tenant] = await db.insert(tenants).values({ slug: "t", name: "T", senderEmail: "info@a.de", inboundForwardTo: "betul@b.de" }).returning();
    [{ id: adminId }] = await db.insert(adminUsers).values({ tenantId: tenant.id, email: "admin@a.de", passwordHash: "x" }).returning();
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("stores once, threads replies by References, and sends a threaded reply", async () => {
    const first = await parseInbound(mail({ From: "ali@example.com", To: "info@a.de", Subject: "Soru", "Message-ID": "<m1@ex>" }));
    const a = await storeInbound(db, tenant.id, first);
    expect(a.threadId).toBe(a.id);
    expect((await storeInbound(db, tenant.id, first)).duplicate).toBe(true);

    const fetchMock = vi.fn(async () => Response.json({ messageId: "<r1@brevo>" }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await sendInboxReply({
      db,
      tenant,
      adminId,
      threadId: a.threadId,
      text: "Merhaba Ali, arayalım.",
      sender: { email: "info@a.de", name: "T" },
      brevo: { apiKey: "k", apiUrl: "https://brevo.test" },
      formatDate: () => "11.12.2026",
    });
    vi.unstubAllGlobals();
    expect(r).toEqual({ ok: true });
    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(sent).toMatchObject({ to: [{ email: "ali@example.com" }], subject: "Re: Soru", headers: { "In-Reply-To": "<m1@ex>", References: "<m1@ex>" } });
    expect(sent.textContent).toContain("> Merhaba,");

    // The customer answers our reply: same conversation.
    const answer = await parseInbound(mail({ From: "ali@example.com", To: "info@a.de", Subject: "Re: Soru", "Message-ID": "<m2@ex>", "In-Reply-To": "<r1@brevo>", References: "<m1@ex> <r1@brevo>" }));
    const b = await storeInbound(db, tenant.id, answer);
    expect(b.threadId).toBe(a.threadId);
    const rows = await db.select().from(inboxMessages);
    expect(rows.map((x) => x.direction).sort()).toEqual(["in", "in", "out"]);
    expect(rows.find((x) => x.direction === "out")).toMatchObject({ messageId: "r1@brevo", status: "sent", sentBy: adminId });
  });

  it("keeps a failed reply visible with its error", async () => {
    const p = await parseInbound(mail({ From: "x@example.com", To: "info@a.de", Subject: "Hi", "Message-ID": "<m9@ex>" }));
    const s = await storeInbound(db, tenant.id, p);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "bad sender" }, { status: 400 })));
    const r = await sendInboxReply({ db, tenant, adminId, threadId: s.threadId, text: "ok", sender: { email: "info@a.de", name: "T" }, brevo: { apiKey: "k", apiUrl: "https://brevo.test" }, formatDate: () => "" });
    vi.unstubAllGlobals();
    expect(r).toEqual({ ok: false, error: "Brevo 400: bad sender" });
    const [out] = await db.select().from(inboxMessages).where(sql`thread_id = ${s.threadId} and direction = 'out'`);
    expect(out).toMatchObject({ status: "failed", error: "Brevo 400: bad sender" });
  });
});
