/**
 * Drizzle wraps driver errors ("Failed query: ..."); the Postgres code / constraint name sit on `cause`.
 * These helpers dig them out so the admin panel can show a friendly Turkish message (never the raw SQL,
 * which contains the query and its parameters) while logs + audit keep the real cause.
 */
type PgLike = { code?: string; constraint_name?: string; column_name?: string; table_name?: string; message?: string; cause?: unknown };

function chain(e: unknown): PgLike[] {
  const out: PgLike[] = [];
  for (let cur = e as PgLike | undefined, i = 0; cur && typeof cur === "object" && i < 5; cur = cur.cause as PgLike | undefined, i++) out.push(cur);
  return out;
}

/** The innermost Postgres error (the one carrying a SQLSTATE code), if any. */
export function pgError(e: unknown): PgLike | undefined {
  return chain(e).find((c) => typeof c.code === "string" && /^[0-9A-Z]{5}$/.test(c.code));
}

export function isConstraintError(e: unknown, name: string): boolean {
  return chain(e).some((c) => c.constraint_name === name || c.message?.includes(name));
}

/** Safe, PII-free details for the audit log / monitoring: SQLSTATE, constraint, column, driver message. */
export function dbErrorDetails(e: unknown): Record<string, unknown> {
  const pg = pgError(e);
  if (!pg) return { message: (e instanceof Error ? e.message : String(e)).replace(/params:[\s\S]*$/, "").slice(0, 300) };
  return { pgCode: pg.code, constraint: pg.constraint_name, table: pg.table_name, column: pg.column_name, message: pg.message?.slice(0, 300) };
}

/** Message safe to show an admin: a Turkish explanation keyed on the Postgres error class, never raw SQL. */
export function adminErrorMessage(e: unknown): string {
  const pg = pgError(e);
  const keep = " Girdiğiniz bilgiler korunuyor; düzeltip tekrar kaydedebilirsiniz.";
  if (pg) {
    switch (pg.code) {
      case "23505":
        return "Bu değer zaten başka bir kayıtta kullanılıyor (benzersiz olmalı)." + keep;
      case "23502":
        return `Zorunlu bir alan boş kaldı${pg.column_name ? ` (${pg.column_name})` : ""}.` + keep;
      case "22001":
        return "Alanlardan biri çok uzun." + keep;
      case "22P02":
      case "22007":
      case "22008":
        return "Alanlardan birinin biçimi geçersiz (sayı, tarih veya bağlantı)." + keep;
      case "23503":
        return "Bağlı bir kayıt bulunamadı (silinmiş olabilir). Sayfayı yenileyip tekrar deneyin.";
      case "42703":
      case "42P01":
        return "Sistem güncellemesi eksik görünüyor; hata kaydedildi (Kayıtlar sayfası)." + keep;
      default:
        if (pg.code?.startsWith("08") || pg.code?.startsWith("57")) return "Veritabanına şu an ulaşılamıyor. Birkaç saniye sonra tekrar deneyin." + keep;
    }
    return "Kaydedilemedi; hata Kayıtlar sayfasına işlendi." + keep;
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/Failed query:|insert into|update "|select /i.test(msg) || (e as PgLike)?.cause) return "Kaydedilemedi; hata Kayıtlar sayfasına işlendi." + keep;
  return msg;
}
