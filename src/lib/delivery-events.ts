import { and, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { emailMessages } from "@/db/schema";

/** Delivery event from any provider, mapped to our email_messages columns. */
export type DeliveryEvent =
  | { kind: "delivered"; at: Date }
  | { kind: "opened"; at: Date }
  | { kind: "clicked"; at: Date }
  | { kind: "problem"; status: "hard_bounce" | "soft_bounce" | "blocked" | "invalid_email" | "spam" | "error"; at: Date };

/** Statuses a later "delivered" may replace (never downgrade opened/clicked or a hard bounce). */
const BEFORE_DELIVERED = ["queued", "sent", "soft_bounce"];
const BEFORE_OPENED = [...BEFORE_DELIVERED, "delivered"];

/**
 * Applies one event to the message the provider knows as `providerMessageId`.
 * Timestamps are always kept; the status only moves forward, because webhooks can arrive out of order.
 */
export async function applyDeliveryEvent(db: DB, providerMessageId: string, e: DeliveryEvent): Promise<void> {
  const byId = eq(emailMessages.providerMessageId, providerMessageId);
  switch (e.kind) {
    case "delivered":
      await db.update(emailMessages).set({ deliveredAt: sql`coalesce(${emailMessages.deliveredAt}, ${e.at.toISOString()}::timestamptz)` }).where(byId);
      await db.update(emailMessages).set({ status: "delivered" }).where(and(byId, inArray(emailMessages.status, BEFORE_DELIVERED)));
      return;
    case "opened":
      await db.update(emailMessages).set({ openedAt: sql`coalesce(${emailMessages.openedAt}, ${e.at.toISOString()}::timestamptz)` }).where(byId);
      await db.update(emailMessages).set({ status: "opened" }).where(and(byId, inArray(emailMessages.status, BEFORE_OPENED)));
      return;
    case "clicked":
      await db.update(emailMessages).set({ clickedAt: sql`coalesce(${emailMessages.clickedAt}, ${e.at.toISOString()}::timestamptz)` }).where(byId);
      await db.update(emailMessages).set({ status: "clicked" }).where(and(byId, inArray(emailMessages.status, [...BEFORE_OPENED, "opened"])));
      return;
    case "problem":
      // A spam complaint always wins; a soft bounce must not hide a later delivery.
      await db
        .update(emailMessages)
        .set({ status: e.status })
        .where(e.status === "spam" || e.status === "hard_bounce" ? byId : and(byId, inArray(emailMessages.status, BEFORE_DELIVERED)));
      return;
  }
}

/** Parses provider times: unix seconds, unix ms, or an ISO/RFC string. Falls back to now. */
export function parseEventTime(v: unknown): Date {
  if (typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v))) {
    const n = Number(v);
    return new Date(n > 1e12 ? n : n * 1000);
  }
  if (typeof v === "string") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}
