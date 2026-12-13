import PostalMime from "postal-mime";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { inboxMessages, type InboxAttachment, type tenants } from "@/db/schema";
import { calendarReplyOf, type CalendarReply } from "./calendar-reply";
import { deliver, type TransportDeps } from "./mail-transport";

type Tenant = typeof tenants.$inferSelect;

/** Bodies above this are cut (the full mail is in the forward recipient's mailbox). */
const MAX_BODY = 400_000;
const cut = (s: string | undefined | null, n = MAX_BODY) => (s ? s.slice(0, n) : null);
/** "<a@b>" -> "a@b" */
export const bareId = (s: string | undefined | null) => (s ? s.trim().replace(/^<|>$/g, "") : null);
/** All message ids in a References / In-Reply-To header. */
export const idsIn = (s: string | undefined | null) => (s ? [...s.matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]) : []);

/** Comma/space/semicolon separated list of addresses (setting "inboundForwardTo"). */
export function parseAddressList(s: string | null | undefined): string[] {
  return [...new Set((s ?? "").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];
}

export type ParsedInbound = {
  messageId: string | null;
  inReplyTo: string | null;
  references: string | null;
  fromEmail: string;
  fromName: string | null;
  replyTo: string | null;
  toEmail: string;
  cc: string | null;
  subject: string | null;
  textBody: string | null;
  htmlBody: string | null;
  attachments: InboxAttachment[];
  /** Automatic calendar answer to our invite ("Abgesagt: …" from Outlook etc.), if this is one. */
  calendar: CalendarReply | null;
};

/** Date header of a raw message (used when importing old mail). */
export async function headerDate(raw: ArrayBuffer | string): Promise<Date | null> {
  const m = await PostalMime.parse(raw);
  const d = m.date ? new Date(m.date) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

const size = (c: ArrayBuffer | Uint8Array | string) => (typeof c === "string" ? c.length : c.byteLength);

/** Parse a raw RFC 5322 message. Envelope addresses are the fallback when headers are missing. */
export async function parseInbound(raw: ArrayBuffer | string, envelope: { from?: string | null; to?: string | null } = {}): Promise<ParsedInbound> {
  const m = await PostalMime.parse(raw);
  const mailbox = (a: unknown) => (a && typeof a === "object" && "address" in a && (a as { address?: string }).address ? (a as { address: string; name: string }) : null);
  const list = (as: unknown[] | undefined) =>
    (as ?? [])
      .flatMap((a) => (a && typeof a === "object" && "group" in a && Array.isArray((a as { group?: unknown[] }).group) ? (a as { group: unknown[] }).group : [a]))
      .map(mailbox)
      .filter((x): x is { address: string; name: string } => !!x)
      .map((x) => x.address)
      .join(", ");
  const from = mailbox(m.from);
  return {
    messageId: bareId(m.messageId),
    inReplyTo: bareId(m.inReplyTo),
    references: m.references?.trim() || null,
    fromEmail: (from?.address || envelope.from || "unknown").toLowerCase(),
    fromName: from?.name || null,
    replyTo: mailbox(m.replyTo?.[0])?.address?.toLowerCase() ?? null,
    toEmail: (envelope.to || list(m.to) || "").toLowerCase(),
    cc: list(m.cc) || null,
    subject: m.subject?.slice(0, 500) ?? null,
    textBody: cut(m.text),
    htmlBody: cut(m.html),
    attachments: (m.attachments ?? [])
      .filter((a) => a.disposition !== "inline" || !a.contentId)
      .slice(0, 50)
      .map((a) => ({ filename: a.filename, mimeType: a.mimeType, size: size(a.content) })),
    calendar: calendarReplyOf({ subject: m.subject, attachments: m.attachments }),
  };
}

/** Thread of an incoming mail: the conversation one of its In-Reply-To / References ids belongs to. */
async function findThread(db: DB, tenantId: string, p: ParsedInbound): Promise<string | null> {
  const ids = [...new Set([p.inReplyTo, ...idsIn(p.references)].filter((x): x is string => !!x))].slice(-20);
  if (!ids.length) return null;
  const [row] = await db
    .select({ threadId: inboxMessages.threadId })
    .from(inboxMessages)
    .where(and(eq(inboxMessages.tenantId, tenantId), inArray(inboxMessages.messageId, ids)))
    .limit(1);
  return row?.threadId ?? null;
}

/** Store one incoming mail. A redelivery of the same Message-ID is not stored twice. */
export async function storeInbound(
  db: DB,
  tenantId: string,
  p: ParsedInbound,
  opts: { createdAt?: Date | null; read?: boolean; imported?: boolean } = {},
): Promise<{ id: string; threadId: string; duplicate: boolean }> {
  if (p.messageId) {
    const [dup] = await db
      .select({ id: inboxMessages.id, threadId: inboxMessages.threadId })
      .from(inboxMessages)
      .where(and(eq(inboxMessages.tenantId, tenantId), eq(inboxMessages.messageId, p.messageId), eq(inboxMessages.direction, "in")))
      .limit(1);
    if (dup) return { ...dup, duplicate: true };
  }
  const id = crypto.randomUUID();
  const threadId = (await findThread(db, tenantId, p)) ?? id;
  const { calendar, ...fields } = p;
  await db.insert(inboxMessages).values({
    id,
    tenantId,
    threadId,
    direction: "in",
    ...fields,
    calendarReply: calendar?.answer ?? null,
    ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    ...(opts.read ? { readAt: new Date() } : {}),
    ...(opts.imported ? { forwardedTo: "(içe aktarıldı)" } : {}),
  });
  return { id, threadId, duplicate: false };
}

/** Split an mbox file (Gmail / Google Takeout export) into raw messages. A plain .eml is one message. */
export function splitMbox(text: string): string[] {
  if (!/^From /.test(text)) return text.trim() ? [text] : [];
  return text
    .split(/\r?\n(?=From \S+ .*\d{4}\r?$)/m)
    .map((chunk) => chunk.replace(/^From [^\n]*\n/, "").replace(/^>(>*From )/gm, "$1"))
    .filter((x) => x.trim());
}

/**
 * One-time import of mail that reached the team before the inbox existed (e.g. exported from Gmail).
 * Only mail addressed to one of `onlyTo` is kept (others are skipped); original dates are kept,
 * nothing is forwarded, imported mail counts as read. Oldest first so replies join their threads.
 */
export async function importInbound(db: DB, tenantId: string, raws: string[], onlyTo: string[]) {
  const want = onlyTo.map((x) => x.toLowerCase());
  const items: { p: ParsedInbound; date: Date | null; all: string }[] = [];
  let failed = 0;
  for (const raw of raws) {
    try {
      const m = await PostalMime.parse(raw);
      const all = [...(m.to ?? []), ...(m.cc ?? []), ...(m.bcc ?? []), ...(m.deliveredTo ? [{ address: m.deliveredTo }] : [])]
        .map((a) => ("address" in a && a.address ? a.address : ""))
        .join(" ")
        .toLowerCase();
      const date = m.date ? new Date(m.date) : null;
      items.push({ p: await parseInbound(raw), date: date && !Number.isNaN(date.getTime()) ? date : null, all });
    } catch {
      failed++;
    }
  }
  items.sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0));
  let imported = 0;
  let duplicates = 0;
  let skipped = 0;
  for (const it of items) {
    if (want.length && !want.some((w) => it.all.includes(w) || it.p.toEmail.includes(w))) {
      skipped++;
      continue;
    }
    const r = await storeInbound(db, tenantId, it.p, { createdAt: it.date, read: true, imported: true });
    if (r.duplicate) duplicates++;
    else imported++;
  }
  return { imported, duplicates, skipped, failed };
}

export async function setForwardResult(db: DB, tenantId: string, id: string, r: { forwardedTo: string[]; error?: string | null }) {
  await db
    .update(inboxMessages)
    .set({ forwardedTo: r.forwardedTo.join(", ") || null, forwardError: r.error || null })
    .where(and(eq(inboxMessages.id, id), eq(inboxMessages.tenantId, tenantId)));
}

/** Where incoming mail is forwarded (Ayarlar > Gelen kutusu). */
export function forwardTargets(tenant: Pick<Tenant, "inboundForwardTo">): string[] {
  return parseAddressList(tenant.inboundForwardTo);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function replySubject(subject: string | null): string {
  const s = (subject ?? "").trim();
  return /^(re|aw|ynt|cevap)\s*:/i.test(s) ? s : `Re: ${s}`.trim();
}

/** Reply body: the admin's text, then the quoted original (plain text, so it reads the same everywhere). */
export function replyBodies(text: string, original: { fromEmail: string; fromName: string | null; createdAt: Date; textBody: string | null }, when: string) {
  const who = original.fromName ? `${original.fromName} <${original.fromEmail}>` : original.fromEmail;
  const quoted = (original.textBody ?? "").trim().slice(0, 20_000);
  const head = `${when}, ${who}:`;
  const plain = `${text.trim()}\n\n${head}\n${quoted.split("\n").map((l) => `> ${l}`).join("\n")}`;
  const html =
    `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap">${esc(text.trim())}</div>` +
    (quoted
      ? `<br><div style="font-family:Arial,sans-serif;font-size:13px;color:#555">${esc(head)}</div>` +
        `<blockquote style="margin:4px 0 0;padding-left:10px;border-left:3px solid #ccc;color:#555;font-family:Arial,sans-serif;font-size:13px;white-space:pre-wrap">${esc(quoted)}</blockquote>`
      : "");
  return { text: plain, html };
}

/** References header for a reply: the original's references plus its own id (RFC 5322 §3.6.4). */
export function replyReferences(original: { references: string | null; messageId: string | null }): string | null {
  const ids = [...idsIn(original.references), ...(original.messageId ? [original.messageId] : [])].slice(-20);
  return ids.length ? ids.map((i) => `<${i}>`).join(" ") : null;
}

export type ReplyResult = { ok: true } | { ok: false; error: string };

/**
 * Send an admin's reply to the latest incoming mail of a thread from the tenant sender (info@), through the
 * same mail transport as all other emails (SMTP2GO / Cloudflare / Brevo), threaded with In-Reply-To /
 * References, and store it in the thread (also when sending failed).
 */
export async function sendInboxReply(args: {
  db: DB;
  tenant: Tenant;
  adminId: string;
  threadId: string;
  text: string;
  sender: { email: string | null; name: string };
  transport?: TransportDeps;
  formatDate: (d: Date) => string;
}): Promise<ReplyResult> {
  const { db, tenant, sender } = args;
  const text = args.text.trim();
  if (!text) return { ok: false, error: "Cevap boş." };
  if (text.length > 50_000) return { ok: false, error: "Cevap çok uzun." };
  const thread = await db
    .select()
    .from(inboxMessages)
    .where(and(eq(inboxMessages.tenantId, tenant.id), eq(inboxMessages.threadId, args.threadId)));
  const last = thread.filter((m) => m.direction === "in").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (!last) return { ok: false, error: "Konuşma bulunamadı." };
  if (!sender.email) return { ok: false, error: "Gönderen adresi yok (Ayarlar > Gönderen e-posta)." };
  const to = last.replyTo || last.fromEmail;
  const subject = replySubject(last.subject);
  const bodies = replyBodies(text, last, args.formatDate(last.createdAt));
  const refs = replyReferences(last);
  const headers: Record<string, string> = {};
  if (last.messageId) headers["In-Reply-To"] = `<${last.messageId}>`;
  if (refs) headers.References = refs;
  let messageId: string | null = null;
  let error: string | null = null;
  try {
    const r = await deliver(
      {
        from: { email: sender.email, name: sender.name },
        to: { email: to, name: last.replyTo ? undefined : last.fromName || undefined },
        subject,
        html: bodies.html,
        text: bodies.text,
        headers: Object.keys(headers).length ? headers : undefined,
        tags: ["inbox_reply"],
      },
      args.transport,
    );
    if (!r.ok) error = "E-posta servisi ayarlı değil (test ortamında e-posta gönderilmez).";
    else messageId = bareId(r.messageId);
  } catch (e) {
    error = `Gönderilemedi: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500);
  }
  await db.insert(inboxMessages).values({
    tenantId: tenant.id,
    threadId: args.threadId,
    direction: "out",
    messageId,
    inReplyTo: last.messageId,
    references: refs,
    fromEmail: sender.email,
    fromName: sender.name,
    toEmail: to,
    subject,
    textBody: text,
    htmlBody: null,
    sentBy: args.adminId,
    status: error ? "failed" : "sent",
    error,
    readAt: new Date(),
  });
  return error ? { ok: false, error } : { ok: true };
}

/** Unread incoming mails (nav badge). Never breaks the panel: 0 on error. */
export async function unreadInboxCount(tenantId: string): Promise<number> {
  try {
    const [r] = await getDb()
      .select({ n: count() })
      .from(inboxMessages)
      .where(and(eq(inboxMessages.tenantId, tenantId), eq(inboxMessages.direction, "in"), isNull(inboxMessages.readAt)));
    return r?.n ?? 0;
  } catch {
    return 0;
  }
}
