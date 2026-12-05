import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : null;
    console.error("[health]", e, cause);
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message.split("\n")[0] : "db", cause: cause ? `${cause.name}: ${cause.message}`.slice(0, 300) : undefined },
      { status: 500 },
    );
  }
}
