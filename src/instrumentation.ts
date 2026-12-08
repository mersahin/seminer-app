import type { Instrumentation } from "next";

/**
 * Server error tracking: every error Next.js captures (render, route handler, server action)
 * becomes a structured log line in Workers Logs and an `error` row in the audit log,
 * which the 15-minute ops check turns into an alert email.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const { log, serializeError } = await import("@/lib/log");
  const e = serializeError(err);
  const path = request.path.split("?")[0];
  // Personal links (/j/<token>) are secrets: never log the token.
  const safePath = path.replace(/^\/j\/[^/]+/, "/j/:token");
  const requestId = (request.headers["cf-ray"] as string | undefined) ?? undefined;
  log.error("request error", { error: err, path: safePath, method: request.method, route: context.routePath, routeType: context.routeType, requestId });
  try {
    const { audit } = await import("@/lib/audit");
    await audit({
      actor: { type: "system" },
      action: "system.error",
      level: "error",
      entityType: "route",
      entityId: context.routePath,
      details: { message: e.message, name: (e as { name?: string }).name, digest: (e as { digest?: string }).digest, path: safePath, method: request.method, routeType: context.routeType },
    });
  } catch {
    // DB unavailable: the log line above is still in Workers Logs, and the health check will alert.
  }
};
