"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { inboxMessages } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { adminActor, audit } from "@/lib/audit";
import { getTenant } from "@/lib/data";
import { senderFor } from "@/lib/email";
import { getEnv } from "@/lib/env";
import { sendInboxReply } from "@/lib/inbox";
import { formatInZone } from "@/lib/time";

export type ReplyState = { ok?: string; error?: string; sentAt?: number };

const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

export async function replyAction(_: ReplyState, form: FormData): Promise<ReplyState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const threadId = String(form.get("threadId") ?? "");
  if (!isId(threadId)) return { error: "Geçersiz konuşma." };
  const env = getEnv();
  const r = await sendInboxReply({
    db: getDb(),
    tenant,
    adminId: me.id,
    threadId,
    text: String(form.get("text") ?? ""),
    sender: senderFor(tenant),
    brevo: { apiKey: env.BREVO_API_KEY, apiUrl: env.BREVO_API_URL! },
    formatDate: (d) => formatInZone(d, "Europe/Berlin"),
  });
  await audit({
    actor: adminActor(me),
    action: r.ok ? "inbox.reply" : "inbox.reply_failed",
    level: r.ok ? "info" : "error",
    entityType: "inbox_thread",
    entityId: threadId,
    details: r.ok ? {} : { error: r.error },
  });
  revalidatePath(`/admin/inbox/${threadId}`);
  revalidatePath("/admin/inbox");
  return r.ok ? { ok: "Cevap gönderildi.", sentAt: Date.now() } : { error: r.error };
}

/** Opening a thread marks its incoming mails as read (for everyone: it's a shared inbox). */
export async function markThreadRead(threadId: string) {
  await requireAdmin();
  const tenant = await getTenant();
  if (!isId(threadId)) return;
  await getDb()
    .update(inboxMessages)
    .set({ readAt: new Date() })
    .where(and(eq(inboxMessages.tenantId, tenant.id), eq(inboxMessages.threadId, threadId), isNull(inboxMessages.readAt)));
}

export async function markThreadUnreadAction(form: FormData) {
  await requireAdmin();
  const tenant = await getTenant();
  const threadId = String(form.get("threadId") ?? "");
  if (!isId(threadId)) return;
  await getDb()
    .update(inboxMessages)
    .set({ readAt: null })
    .where(and(eq(inboxMessages.tenantId, tenant.id), eq(inboxMessages.threadId, threadId), eq(inboxMessages.direction, "in")));
  revalidatePath("/admin/inbox");
}
