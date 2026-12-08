import { getEnv } from "./env";

/** Internal endpoints are only callable by the Worker's own scheduled handler (Bearer CRON_SECRET). */
export function isCronRequest(req: Request): boolean {
  const secret = getEnv().CRON_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}
