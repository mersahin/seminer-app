import { buildIcs } from "@/lib/calendar";
import { calendarEventFor, getRegistrationByToken } from "@/lib/personal";
import { allowRequest } from "@/lib/ratelimit";

export async function GET(_req: Request, ctx: RouteContext<"/j/[token]/ics">) {
  const { token } = await ctx.params;
  if (!(await allowRequest("LINK_LIMITER"))) return new Response("Too many requests", { status: 429 });
  const row = await getRegistrationByToken(token);
  if (!row) return new Response("Not found", { status: 404 });
  const ics = buildIcs(calendarEventFor(row.registration, row.seminar));
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'attachment; filename="seminer.ics"',
      "cache-control": "private, no-store",
    },
  });
}
