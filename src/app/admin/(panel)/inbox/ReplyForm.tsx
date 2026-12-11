"use client";

import { useActionState, useEffect, useRef } from "react";
import { replyAction, type ReplyState } from "./actions";

export function ReplyForm({ threadId, to, from }: { threadId: string; to: string; from: string }) {
  const [state, action, pending] = useActionState<ReplyState, FormData>(replyAction, {});
  const ref = useRef<HTMLTextAreaElement>(null);
  const key = `inbox-reply:${threadId}`;
  // Keep the draft in the browser until it was sent (same promise as the other forms: nothing typed is lost).
  useEffect(() => {
    if (ref.current && !ref.current.value) ref.current.value = localStorage.getItem(key) ?? "";
  }, [key]);
  useEffect(() => {
    if (state.sentAt && ref.current) {
      ref.current.value = "";
      localStorage.removeItem(key);
    }
  }, [state.sentAt, key]);
  return (
    <form action={action} className="card space-y-3" id="cevap">
      <h2 className="font-semibold">Cevap yaz</h2>
      <p className="text-xs text-zinc-500">
        Kime: <b>{to}</b> · Kimden: <b>{from}</b>. Orijinal mesaj alıntı olarak altına eklenir, cevap aynı konuşmanın devamı olarak görünür.
      </p>
      <input type="hidden" name="threadId" value={threadId} />
      <textarea
        ref={ref}
        name="text"
        rows={8}
        required
        className="input"
        placeholder="Merhaba, …"
        onChange={(e) => localStorage.setItem(key, e.target.value)}
      />
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? "Gönderiliyor…" : "Gönder"}</button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
    </form>
  );
}
