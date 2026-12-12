"use client";

import { useActionState } from "react";
import { backupNowAction, type BackupFormState } from "./actions";

export function BackupNowButton() {
  const [state, action, pending] = useActionState<BackupFormState>(backupNowAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button className="btn" disabled={pending}>{pending ? "Yedekleniyor…" : "Şimdi yedek al"}</button>
      {state.ok && <span className="text-sm text-emerald-700">{state.ok}</span>}
      {state.error && <span className="text-sm text-red-700">{state.error}</span>}
    </form>
  );
}
