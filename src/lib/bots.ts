/**
 * Link-preview crawlers (WhatsApp, Telegram, iMessage, Facebook, …). They must get the page with its
 * share tags instead of a redirect to Zoom/booking/WhatsApp, and must never count as a click.
 */
const PREVIEW_BOT_RE =
  /WhatsApp|facebookexternalhit|facebookcatalog|Facebot|meta-externalagent|Twitterbot|TelegramBot|Slackbot|Discordbot|LinkedInBot|SkypeUriPreview|Pinterest|redditbot|vkShare|Viber|SignalBot|Snapchat|Embedly|Applebot|Googlebot|Google-InspectionTool|bingbot|BingPreview|YandexBot|DuckDuckBot|Iframely|preview|bot\b|crawler|spider/i;

export function isPreviewBot(userAgent: string | null | undefined): boolean {
  return !!userAgent && PREVIEW_BOT_RE.test(userAgent);
}
