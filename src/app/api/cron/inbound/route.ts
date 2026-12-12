import { getDb } from "@/db";
import { getTenant } from "@/lib/data";
import { isCronRequest } from "@/lib/cron-auth";
import { forwardTargets, parseInbound, setForwardResult, storeInbound } from "@/lib/inbox";
import { log } from "@/lib/log";
import { maskEmail } from "@/lib/privacy";

/**
 * Incoming mail for the admin inbox. Only the Worker's own email handler calls this (Bearer CRON_SECRET):
 * POST = raw RFC 5322 message (envelope in x-envelope-from / x-envelope-to). Stores it and answers where
 * the Worker must forward it. PUT = forwarding result for a stored message.
 */
export async function POST(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const raw = await req.arrayBuffer();
  const tenant = await getTenant();
  const parsed = await parseInbound(raw, { from: req.headers.get("x-envelope-from"), to: req.headers.get("x-envelope-to") });
  const r = await storeInbound(getDb(), tenant.id, parsed);
  log.info("inbound email stored", { id: r.id, thread: r.threadId, duplicate: r.duplicate, from: maskEmail(parsed.fromEmail), bytes: raw.byteLength });
  return Response.json({ ...r, forwardTo: forwardTargets(tenant) });
}

export async function PUT(req: Request) {
  if (!isCronRequest(req)) return new Response("Forbidden", { status: 403 });
  const body = (await req.json()) as { id: string; forwardedTo: string[]; error?: string | null };
  const tenant = await getTenant();
  await setForwardResult(getDb(), tenant.id, body.id, body);
  if (body.error) log.error("inbound forward failed", { id: body.id, error: body.error });
  return Response.json({ ok: true });
}
