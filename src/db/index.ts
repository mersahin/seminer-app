import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { cache } from "react";
import * as schema from "./schema";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv } from "@/lib/env";

export type DB = PostgresJsDatabase<typeof schema>;

/**
 * Never more queries in flight than open connections.
 * Measured on the test Worker (10 Dec, /api/health?parallel=N): through Hyperdrive, a query that
 * postgres.js pipelines behind another one on a busy connection never returns, so the request
 * hangs until Cloudflare cancels it. 5 distinct queries at once with a pool of 5 worked, the 6th
 * hung. That froze the seminar detail page (7 queries in parallel) and every save that redirects
 * to it. So queries wait here, in our code, until a connection is free.
 */
type Sql = ReturnType<typeof postgres>;
function gate(client: Sql, limit: number): Sql {
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = () => (active < limit ? (active++, Promise.resolve()) : new Promise<void>((r) => waiting.push(r)));
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };
  const run = <T,>(fn: () => PromiseLike<T>): Promise<T> => acquire().then(() => Promise.resolve(fn()).finally(release));
  return new Proxy(client, {
    get(target, key, receiver) {
      if (key === "unsafe") {
        return (query: string, params?: unknown[], options?: object) => {
          // postgres.js queries are lazy: nothing is sent before .then()/.values() is called.
          const exec = (values: boolean) =>
            run(() => {
              const q = target.unsafe(query, params as never, options as never);
              return values ? q.values() : q;
            });
          return {
            then: (ok?: (v: unknown) => unknown, err?: (e: unknown) => unknown) => exec(false).then(ok, err),
            values: () => exec(true),
          };
        };
      }
      if (key === "begin") return (...args: unknown[]) => run(() => (target.begin as (...a: unknown[]) => Promise<unknown>)(...args));
      return Reflect.get(target, key, receiver);
    },
  });
}
export function createDb(connectionString: string, opts: { max?: number } = {}): DB {
  const max = opts.max ?? 5;
  const client = postgres(connectionString, {
    max,
    fetch_types: false,
    // Fail instead of hanging forever if a connection cannot be opened.
    connect_timeout: 10,
  });
  return drizzle(gate(client, max), { schema });
}

/**
 * One client per request. On Workers, I/O objects cannot be shared across requests,
 * so we must not keep a module-level client there.
 */
const isWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
const perRequest = new WeakMap<object, DB>();
const g = globalThis as unknown as { __seminerDb?: DB };

export const getDb = cache((): DB => {
  const env = getEnv();
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL / HYPERDRIVE not configured");
  // Workers: sockets cannot be shared across requests -> one client per request.
  if (isWorkers) {
    let key: object | undefined;
    try {
      key = getCloudflareContext().ctx as unknown as object;
    } catch {}
    // On Workers a query that has to WAIT for a free pool connection never resumes (the request
    // hangs until cancelled). Live 10 Dec: seminar detail ran 7 queries at once with max 5 -> hung;
    // max 1 made every page with 2 concurrent queries hang. So: keep the pool at 5 and never run
    // more than a few queries in parallel in one request (see /api/health?parallel=N).
    if (!key) return createDb(url);
    let db = perRequest.get(key);
    if (!db) perRequest.set(key, (db = createDb(url)));
    return db;
  }
  // Node (dev, tests, scripts): one shared pool for the process.
  return (g.__seminerDb ??= createDb(url));
});

export { schema };
