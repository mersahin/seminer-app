/**
 * Traffic source ("channel") of a link visit, derived on the server from the request alone.
 * Only the derived label is stored (no user agent, no referrer, no IP): data minimisation.
 *
 * Order of evidence:
 * 1. an explicit tag on the link (?k=wa, ?src=instagram, ?utm_source=facebook), set by whoever shares it;
 * 2. an in-app browser in the user agent (Instagram, Facebook, TikTok, LinkedIn, Snapchat, Telegram …);
 * 3. the referrer (l.instagram.com, android-app://com.whatsapp/, google.com, mail clients …);
 * 4. otherwise "direct" (typed, copied, or an app that sends no signal, e.g. WhatsApp on iPhone).
 */
export const CHANNELS = [
  "whatsapp",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "telegram",
  "linkedin",
  "x",
  "snapchat",
  "email",
  "sms",
  "google",
  "web",
  "direct",
] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABEL: Record<Channel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  telegram: "Telegram",
  linkedin: "LinkedIn",
  x: "X (Twitter)",
  snapchat: "Snapchat",
  email: "E-posta",
  sms: "SMS",
  google: "Google arama",
  web: "Başka web sitesi",
  direct: "Doğrudan / bilinmiyor",
};

/** Label for a stored value; null = visit recorded before channel tracking started. */
export function channelLabel(c: string | null | undefined): string {
  if (!c) return "Ölçüm öncesi";
  return CHANNEL_LABEL[c as Channel] ?? c;
}

/** Short tags people can append to a link (?k=wa). Longer names and utm_source values also work. */
const TAGS: Record<string, Channel> = {
  wa: "whatsapp",
  whatsapp: "whatsapp",
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  fb: "facebook",
  facebook: "facebook",
  meta: "facebook",
  tt: "tiktok",
  tiktok: "tiktok",
  yt: "youtube",
  youtube: "youtube",
  tg: "telegram",
  telegram: "telegram",
  li: "linkedin",
  linkedin: "linkedin",
  x: "x",
  twitter: "x",
  sc: "snapchat",
  snapchat: "snapchat",
  mail: "email",
  email: "email",
  newsletter: "email",
  sms: "sms",
  google: "google",
  web: "web",
};

/** A tag from the URL or the registration form, normalised; null when it is not a known channel. */
export function channelFromTag(tag: unknown): Channel | null {
  if (typeof tag !== "string") return null;
  const k = tag.trim().toLowerCase().slice(0, 40);
  if (!k) return null;
  if (TAGS[k]) return TAGS[k];
  return (CHANNELS as readonly string[]).includes(k) ? (k as Channel) : null;
}

const UA_RULES: [RegExp, Channel][] = [
  [/Instagram/i, "instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS|\[FB/i, "facebook"],
  [/musical_ly|BytedanceWebview|TikTok|trill_/i, "tiktok"],
  [/LinkedInApp/i, "linkedin"],
  [/Snapchat/i, "snapchat"],
  [/Telegram/i, "telegram"],
  [/WhatsApp/i, "whatsapp"],
  [/Twitter/i, "x"],
  [/GSA\//, "google"],
];

const REF_RULES: [RegExp, Channel][] = [
  [/whatsapp/i, "whatsapp"],
  [/instagram/i, "instagram"],
  [/facebook|fb\.(com|me)|messenger/i, "facebook"],
  [/tiktok/i, "tiktok"],
  [/youtube|youtu\.be/i, "youtube"],
  [/telegram|t\.me/i, "telegram"],
  [/linkedin|lnkd\.in/i, "linkedin"],
  [/(^|\.|\/\/)(t\.co|x\.com|twitter\.com)/i, "x"],
  [/snapchat/i, "snapchat"],
  [/mail\.|outlook\.|gmx\.|web\.de|t-online|yahoo\.|com\.google\.android\.gm|android\.email/i, "email"],
  [/google\./i, "google"],
];

export function detectChannel(input: { tag?: unknown; userAgent?: string | null; referer?: string | null; ownHost?: string | null }): Channel {
  try {
    const tagged = channelFromTag(input.tag);
    if (tagged) return tagged;
    const ua = input.userAgent ?? "";
    for (const [re, ch] of UA_RULES) if (re.test(ua)) return ch;
    const ref = (input.referer ?? "").slice(0, 300);
    if (ref) {
      let host = ref;
      try {
        host = new URL(ref).host || ref;
      } catch {}
      // Our own pages (form → personal page, reloads) say nothing about where the visitor came from.
      if (input.ownHost && host.toLowerCase() === input.ownHost.toLowerCase()) return "direct";
      for (const [re, ch] of REF_RULES) if (re.test(ref)) return ch;
      return "web";
    }
  } catch {}
  return "direct";
}

/** First value of a search param. */
export function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Tag from a page's search params: ?k=, ?src= or ?utm_source=. */
export function tagFromSearchParams(sp: Record<string, string | string[] | undefined>): string | undefined {
  return firstParam(sp.k) ?? firstParam(sp.src) ?? firstParam(sp.utm_source);
}
