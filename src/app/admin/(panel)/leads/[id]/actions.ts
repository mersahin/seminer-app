"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { registrations } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { adminActor, audit } from "@/lib/audit";
import { getTenant } from "@/lib/data";
import { addNote, isFollowupStatus, NOTE_MAX, parseDay, saveFollowup } from "@/lib/lead-followup";
import { isUuid } from "@/lib/leads";

export type FollowupState = { ok?: string; error?: string; at?: number };

/** The lead behind a registration id (the lead page URL), within this tenant. */
async function leadKey(registrationId: string, tenantId: string): Promise<string | null> {
  if (!isUuid(registrationId)) return null;
  const [r] = await getDb()
    .select({ em: registrations.emailNormalized })
    .from(registrations)
    .where(and(eq(registrations.id, registrationId), eq(registrations.tenantId, tenantId)))
    .limit(1);
  return r?.em ?? null;
}

export async function saveFollowupAction(_: FollowupState, form: FormData): Promise<FollowupState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = String(form.get("registrationId") ?? "");
  const em = await leadKey(id, tenant.id);
  if (!em) return { error: "Lead bulunamadı." };
  const status = form.get("status");
  const followUpOn = parseDay(form.get("followUpOn"));
  if (!isFollowupStatus(status)) return { error: "Geçersiz durum." };
  if (followUpOn === undefined) return { error: "Tarih geçersiz." };
  await saveFollowup(getDb(), tenant.id, em, { status, followUpOn }, me.id);
  await audit({ actor: adminActor(me), action: "lead.followup", entityType: "registration", entityId: id, details: { status, followUpOn } });
  revalidatePath(`/admin/leads/${id}`);
  revalidatePath("/admin/leads");
  return { ok: "Kaydedildi.", at: Date.now() };
}

export async function addNoteAction(_: FollowupState, form: FormData): Promise<FollowupState> {
  const me = await requireAdmin();
  const tenant = await getTenant();
  const id = String(form.get("registrationId") ?? "");
  const em = await leadKey(id, tenant.id);
  if (!em) return { error: "Lead bulunamadı." };
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Not boş olamaz." };
  if (body.length > NOTE_MAX) return { error: `Not en fazla ${NOTE_MAX} karakter olabilir.` };
  await addNote(getDb(), tenant.id, em, body, me);
  // The note text is personal data: only the fact is logged.
  await audit({ actor: adminActor(me), action: "lead.note", entityType: "registration", entityId: id, details: { length: body.length } });
  revalidatePath(`/admin/leads/${id}`);
  return { ok: "Not eklendi.", at: Date.now() };
}
