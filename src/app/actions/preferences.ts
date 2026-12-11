"use server";

import { getDb } from "@/db";
import { preferenceTarget, savePreferences } from "@/lib/preferences";
import { ALL, normalizeChoice } from "@/lib/unsubscribe";

export type PreferencesState = { ok?: boolean; error?: string; unsubscribed?: string[] };

/** Save the email choice from the /abonelik page. "keep" lists the categories the person still wants. */
export async function savePreferencesAction(_: PreferencesState, form: FormData): Promise<PreferencesState> {
  const db = getDb();
  const target = await preferenceTarget(db, String(form.get("token") ?? ""));
  if (!target) return { error: "invalid" };
  const intent = String(form.get("intent") ?? "save");
  let unsubscribed: string[];
  if (intent === "all") unsubscribed = [ALL];
  else if (intent === "resubscribe") unsubscribed = [];
  else {
    const keep = form.getAll("keep").map(String);
    unsubscribed = normalizeChoice(["reminders", "followup", "updates"].filter((c) => !keep.includes(c)));
  }
  await savePreferences(db, target, unsubscribed, "page");
  return { ok: true, unsubscribed };
}
