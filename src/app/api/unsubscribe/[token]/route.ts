import { getDb } from "@/db";
import { preferenceTarget, savePreferences } from "@/lib/preferences";
import { ALL } from "@/lib/unsubscribe";

/**
 * RFC 8058 one-click unsubscribe: mail clients POST here ("List-Unsubscribe=One-Click") when the person
 * presses "Abbestellen" in Gmail / Yahoo / Apple Mail. Leaves all emails. GET only points to the page,
 * so link scanners can never unsubscribe anyone.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/unsubscribe/[token]">) {
  const { token } = await ctx.params;
  const db = getDb();
  const target = await preferenceTarget(db, token);
  if (!target) return new Response("invalid link", { status: 404 });
  await savePreferences(db, target, [ALL], "one_click");
  return new Response("ok", { status: 200 });
}

export async function GET(req: Request, ctx: RouteContext<"/api/unsubscribe/[token]">) {
  const { token } = await ctx.params;
  return Response.redirect(new URL(`/abonelik/${encodeURIComponent(token)}`, req.url), 303);
}
