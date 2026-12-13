import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type DB } from "@/db";
import { inboxMessages, registrations, seminars, tenants } from "@/db/schema";
import { applyCalendarReply, calendarReplyOf, parseIcsReply, registrationIdFromUid, subjectAnswer } from "@/lib/calendar-reply";
import { parseInbound, storeInbound } from "@/lib/inbox";
import { createRegistration } from "@/lib/registration";

const ics = (partstat: string, uid = "11111111-2222-3333-4444-555555555555@seminer-app") =>
  [
    "BEGIN:VCALENDAR",
    "METHOD:REPLY",
    "PRODID:Microsoft Exchange Server 2010",
    "BEGIN:VEVENT",
    `ATTENDEE;PARTSTAT=${partstat};CN=Sibel Salman:mailto:sibel@example.de`,
    "UID:" + uid,
    "SUMMARY;LANGUAGE=de-DE:Abgesagt: Almanya'da Ev Almak",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

/** Outlook-style decline: text body plus a text/calendar METHOD=REPLY part. */
const outlookReply = (subject: string, partstat: string, uid?: string) =>
  [
    'From: "Sibel Salman" <Sibel@Example.de>',
    "To: info@a.de",
    `Subject: ${subject}`,
    `Message-ID: <${Math.random().toString(36).slice(2)}@outlook>`,
    "MIME-Version: 1.0",
    'Content-Type: multipart/alternative; boundary="b"',
    "",
    "--b",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "",
    "--b",
    'Content-Type: text/calendar; charset="utf-8"; method=REPLY',
    "",
    ics(partstat, uid),
    "--b--",
    "",
  ].join("\r\n");

describe("calendar reply detection", () => {
  it("reads PARTSTAT and UID from an ICS reply, ignores invites", () => {
    expect(parseIcsReply(ics("DECLINED"))).toEqual({ answer: "declined", uid: "11111111-2222-3333-4444-555555555555@seminer-app" });
    expect(parseIcsReply(ics("ACCEPTED"))?.answer).toBe("accepted");
    expect(parseIcsReply(ics("DECLINED").replace("METHOD:REPLY", "METHOD:REQUEST"))).toBeNull();
  });
  it("falls back to the subject prefix", () => {
    expect(subjectAnswer("Abgesagt: Almanya'da Ev Almak")).toBe("declined");
    expect(subjectAnswer("Declined: X")).toBe("declined");
    expect(subjectAnswer("Zugesagt: X")).toBe("accepted");
    expect(subjectAnswer("Re: Abgesagt")).toBeNull();
    expect(calendarReplyOf({ subject: "Abgesagt: X", attachments: [] })).toEqual({ answer: "declined", uid: null });
  });
  it("maps our invite UID back to the registration", () => {
    expect(registrationIdFromUid("11111111-2222-3333-4444-555555555555@seminer-app")).toBe("11111111-2222-3333-4444-555555555555");
    expect(registrationIdFromUid("abc@google.com")).toBeNull();
  });
  it("parseInbound finds the ICS part of an Outlook decline", async () => {
    const p = await parseInbound(outlookReply("Abgesagt: Almanya'da Ev Almak", "DECLINED"));
    expect(p.calendar?.answer).toBe("declined");
    expect(p.calendar?.uid).toContain("@seminer-app");
  });
});

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("calendar decline cancels the registration (Postgres)", () => {
  let db: DB;
  let tenant: typeof tenants.$inferSelect;
  let seminarId: string;

  beforeAll(async () => {
    db = createDb(url!);
    await db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
    await migrate(db, { migrationsFolder: "drizzle" });
    [tenant] = await db.insert(tenants).values({ slug: "t", name: "T", senderEmail: "info@a.de" }).returning();
    [{ id: seminarId }] = await db
      .insert(seminars)
      .values({ tenantId: tenant.id, slug: "ev", title: "Almanya'da Ev Almak", startsAt: new Date(Date.now() + 7 * 86400_000), status: "published" })
      .returning({ id: seminars.id });
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  const register = async () => {
    const r = await createRegistration(db, {
      tenantId: tenant.id,
      seminarId,
      input: { firstName: "Kemal", lastName: "Salman", email: "sibel@example.de", phone: null, answers: {}, marketingConsent: false, whatsappConsent: false, contactConsent: false, timezone: null },
    });
    return r.registration;
  };

  it("declined -> cancelled (by UID), accepted -> undone, admin cancel stays, re-register reactivates", async () => {
    const reg = await register();
    const decline = await parseInbound(outlookReply("Abgesagt: Almanya'da Ev Almak", "DECLINED", `${reg.id}@seminer-app`));
    const stored = await storeInbound(db, tenant.id, decline);
    const [msg] = await db.select().from(inboxMessages).where(eq(inboxMessages.id, stored.id));
    expect(msg.calendarReply).toBe("declined");
    expect(await applyCalendarReply(db, tenant.id, decline.fromEmail, decline.calendar!)).toEqual({ registrationId: reg.id, changed: true });
    let [row] = await db.select().from(registrations).where(eq(registrations.id, reg.id));
    expect(row.cancelledAt).not.toBeNull();
    expect(row.cancelSource).toBe("calendar");

    // A later "Zugesagt" undoes a calendar cancellation.
    await applyCalendarReply(db, tenant.id, "sibel@example.de", { answer: "accepted", uid: null });
    [row] = await db.select().from(registrations).where(eq(registrations.id, reg.id));
    expect(row.cancelledAt).toBeNull();

    // Subject-only decline (no ICS) matches the only upcoming registration.
    expect((await applyCalendarReply(db, tenant.id, "SIBEL@example.de", { answer: "declined", uid: null }))?.changed).toBe(true);
    // Registering again reactivates instead of "already registered" with a cancelled row.
    const again = await createRegistration(db, {
      tenantId: tenant.id,
      seminarId,
      input: { firstName: "Kemal", lastName: "Salman", email: "sibel@example.de", phone: null, answers: {}, marketingConsent: false, whatsappConsent: false, contactConsent: false, timezone: null },
    });
    expect(again.status).toBe("duplicate");
    [row] = await db.select().from(registrations).where(eq(registrations.id, reg.id));
    expect(row.cancelledAt).toBeNull();

    // An admin cancellation is never undone by a calendar answer.
    await db.update(registrations).set({ cancelledAt: new Date(), cancelSource: "admin" }).where(eq(registrations.id, reg.id));
    expect((await applyCalendarReply(db, tenant.id, "sibel@example.de", { answer: "accepted", uid: null }))?.changed).toBe(false);
  });

  it("unknown sender: nothing happens", async () => {
    expect(await applyCalendarReply(db, tenant.id, "nobody@example.de", { answer: "declined", uid: null })).toBeNull();
  });
});
