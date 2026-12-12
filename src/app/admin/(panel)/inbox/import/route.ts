import { getDb } from "@/db";
import { adminActor, audit } from "@/lib/audit";
import { getAdmin } from "@/lib/auth";
import { getTenant } from "@/lib/data";
import { importInbound, parseAddressList, splitMbox } from "@/lib/inbox";

const MAX_BYTES = 50 * 1024 * 1024;

/**
 * One-time import of old mail into the inbox: .eml or .mbox files (Gmail "Nachricht herunterladen" /
 * Google Takeout). Only mail addressed to the tenant sender address (info@) is kept, or to the
 * addresses given in "to". Plain form post; answers with a redirect back to the inbox and a summary.
 */
export async function POST(req: Request) {
  const me = await getAdmin();
  if (!me) return new Response("Unauthorized", { status: 401 });
  const tenant = await getTenant();
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && "text" in f && f.size > 0);
  const back = (q: Record<string, string | number>) =>
    new Response(null, { status: 303, headers: { location: `/admin/inbox?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}` } });
  if (!files.length) return back({ import_error: "Dosya seçilmedi." });
  if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return back({ import_error: "Dosyalar çok büyük (en fazla 50 MB)." });
  const onlyTo = parseAddressList(String(form.get("to") ?? "")).length
    ? parseAddressList(String(form.get("to")))
    : parseAddressList(tenant.senderEmail);
  const raws = (await Promise.all(files.map(async (f) => splitMbox(await f.text())))).flat();
  const r = await importInbound(getDb(), tenant.id, raws, onlyTo);
  await audit({ actor: adminActor(me), action: "inbox.import", entityType: "inbox", details: { files: files.length, ...r, onlyTo } });
  return back({ imported: r.imported, dup: r.duplicates, skipped: r.skipped, failed: r.failed });
}
