/**
 * Drizzle wraps driver errors ("Failed query: ..."); the Postgres constraint name sits on `cause`.
 * Walk the cause chain so unique-constraint violations can be turned into friendly messages.
 */
export function isConstraintError(e: unknown, name: string): boolean {
  for (let cur = e as { constraint_name?: string; message?: string; cause?: unknown } | undefined, i = 0; cur && i < 5; cur = cur.cause as typeof cur, i++) {
    if (cur.constraint_name === name || cur.message?.includes(name)) return true;
  }
  return false;
}

/** Message safe to show an admin: never the raw SQL (it contains the query and its parameters). */
export function adminErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/^Failed query:/i.test(msg) || (e as { cause?: unknown })?.cause) return "Kaydedilemedi. Lütfen tekrar deneyin.";
  return msg;
}
