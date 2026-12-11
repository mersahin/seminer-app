import { getPublicSeminar, getTenant } from "@/lib/data";
import { getRegistrationByToken } from "@/lib/personal";
import { seminarVersion } from "@/lib/seminarVersion";

const noStore = { "cache-control": "no-store" };

/**
 * GET /api/live?j={token} or ?s={slug}: current version of the seminar shown on an open page.
 * One small query, no click is logged, no personal data in the answer.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = q.get("j");
  const slug = q.get("s");
  let v: string | null = null;
  if (token) {
    const row = await getRegistrationByToken(token);
    v = row ? seminarVersion(row.seminar) : null;
  } else if (slug && /^[a-z0-9-]{1,80}$/.test(slug)) {
    const s = await getPublicSeminar((await getTenant()).id, slug);
    v = s ? seminarVersion(s) : null;
  }
  return Response.json({ v }, { status: v ? 200 : 404, headers: noStore });
}
