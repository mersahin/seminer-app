import type { Metadata } from "next";
import type { Seminar } from "./data";
import { formatInZone } from "./time";

/**
 * Share-preview tags for seminar links (WhatsApp, Telegram, iMessage …). og:image comes from the
 * route's opengraph-image file. A description is always set: WhatsApp shows a bare title otherwise.
 */
export function seminarMetadata(s: Seminar, opts: { path: string; inviter?: string | null }): Metadata {
  const de = s.locale === "de";
  const when = `${formatInZone(s.startsAt, s.timezone, s.locale)} (${de ? "deutsche Zeit" : "Almanya saati"})`;
  const lead = opts.inviter
    ? de
      ? `${opts.inviter} lädt Sie ein. `
      : `${opts.inviter} sizi davet ediyor. `
    : "";
  const free = de ? "Kostenloses Online-Seminar" : "Ücretsiz online seminer";
  const own = s.description.replace(/\s+/g, " ").trim();
  const description = `${lead}${free} · ${when}${own ? ` · ${own}` : ""}`.slice(0, 200);
  return {
    title: s.title,
    description,
    alternates: { canonical: opts.path },
    openGraph: { title: s.title, description, url: opts.path, type: "website", locale: de ? "de_DE" : "tr_TR" },
    twitter: { card: "summary_large_image", title: s.title, description },
  };
}
