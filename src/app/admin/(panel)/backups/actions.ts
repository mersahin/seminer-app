"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { adminActor } from "@/lib/audit";
import { requireSuperadmin } from "@/lib/auth";
import { backupBucket, runBackup } from "@/lib/backup-store";
import { errorText } from "@/lib/ops";

export type BackupFormState = { ok?: string; error?: string };

export async function backupNowAction(): Promise<BackupFormState> {
  const me = await requireSuperadmin();
  const bucket = backupBucket();
  if (!bucket) return { error: "Yedek deposu (R2) bu ortama bağlı değil." };
  try {
    const r = await runBackup(getDb(), bucket, { actor: adminActor(me), reason: "manual" });
    revalidatePath("/admin/backups");
    return { ok: `Yedek alındı ve doğrulandı: ${r.rows} satır, ${(r.bytes / 1024).toFixed(0)} KB.` };
  } catch (e) {
    return { error: `Yedek alınamadı: ${errorText(e)}` };
  }
}
