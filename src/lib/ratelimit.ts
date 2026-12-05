import { getCloudflareContext } from "@opennextjs/cloudflare";
import { headers } from "next/headers";

type Limiter = { limit(o: { key: string }): Promise<{ success: boolean }> };

/** Per-IP limit via the Workers Rate Limiting binding. No-op outside Workers. */
export async function allowRequest(binding: "LINK_LIMITER" | "FORM_LIMITER"): Promise<boolean> {
  let limiter: Limiter | undefined;
  try {
    limiter = (getCloudflareContext().env as unknown as Record<string, Limiter>)[binding];
  } catch {
    return true;
  }
  if (!limiter) return true;
  const ip = (await headers()).get("cf-connecting-ip") ?? "unknown";
  try {
    return (await limiter.limit({ key: ip })).success;
  } catch {
    return true;
  }
}
