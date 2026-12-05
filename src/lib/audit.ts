import { headers } from "next/headers";
import { getDb } from "@/db";
import { auditLog } from "@/db/schema";
import { getEnv } from "./env";
import { log } from "./log";
import { hashIp, scrubText } from "./privacy";

export type AuditActor =
  | { type: "admin"; id: string; email: string; tenantId: string }
  | { type: "public" | "system" | "webhook"; tenantId?: string | null };

export type AuditEntry = {
  actor: AuditActor;
  action: string;
  level?: "info" | "warn" | "error";
  entityType?: string;
  entityId?: string | null;
  /** Never put plain personal data here (use ids, counts, masked values). */
  details?: Record<string, unknown>;
};

async function requestMeta() {
  try {
    const h = await headers();
    return {
      ip: h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      country: h.get("cf-ipcountry"),
      requestId: h.get("cf-ray"),
    };
  } catch {
    return { ip: null, country: null, requestId: null }; // outside a request (cron, scripts)
  }
}

function scrubDetails(d: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue;
    out[k] = typeof v === "string" ? scrubText(v).slice(0, 500) : v;
  }
  return out;
}

/** Write one audit row + a structured log line. Never throws: auditing must not break the action. */
export async function audit(e: AuditEntry): Promise<void> {
  const meta = await requestMeta();
  const details = scrubDetails(e.details);
  const level = e.level ?? "info";
  const actorLabel = e.actor.type === "admin" ? e.actor.email : null;
  log[level](`audit:${e.action}`, {
    actor: e.actor.type,
    actorId: e.actor.type === "admin" ? e.actor.id : undefined,
    entityType: e.entityType,
    entityId: e.entityId ?? undefined,
    requestId: meta.requestId ?? undefined,
    ...details,
  });
  try {
    await getDb()
      .insert(auditLog)
      .values({
        tenantId: e.actor.tenantId ?? null,
        actorType: e.actor.type,
        actorId: e.actor.type === "admin" ? e.actor.id : null,
        actorLabel,
        action: e.action,
        level,
        entityType: e.entityType ?? null,
        entityId: e.entityId ?? null,
        details,
        ipHash: await hashIp(meta.ip, getEnv().AUTH_SECRET),
        country: meta.country,
        requestId: meta.requestId,
      });
  } catch (err) {
    log.error("audit insert failed", { action: e.action, error: err });
  }
}

/** Shorthand for an admin user row. */
export const adminActor = (u: { id: string; email: string; tenantId: string }): AuditActor => ({
  type: "admin",
  id: u.id,
  email: u.email,
  tenantId: u.tenantId,
});
