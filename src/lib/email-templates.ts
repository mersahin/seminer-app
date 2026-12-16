/**
 * Email template system (pure: used on the server to send and in the admin editor for live preview).
 *
 * A template is { subject, html } with {placeholders}. Resolution order for a seminar email:
 *   seminar.email_templates[kind]  ->  tenant.email_templates["{locale}:{kind}"]  ->  built-in default.
 * The layout (white card) and the legal footer (Impressum, Datenschutz, Erstinformation) are always
 * added around the body, so an edited template can never drop them.
 */
import type { EmailTemplate, EmailTemplates } from "@/db/schema";
import { t, type Dict } from "./i18n";
import { beforeLabel, CUSTOM_KIND_RE, type ReminderStep } from "./reminders";

export type TemplateAudience = "participant" | "consultant" | "layout";

export type TemplateKindInfo = {
  kind: string;
  label: string;
  when: string;
  audience: TemplateAudience;
  /** Can be switched off (per default or per seminar). The confirmation email cannot. */
  optional: boolean;
};

/** Every email that has a template, in the order it reaches people. Other features add their kinds here. */
export const TEMPLATE_KINDS = [
  { kind: "confirmation", label: "Kayıt onayı", when: "Kayıttan hemen sonra (takvim dosyasıyla); 'tekrar gönder' de bunu kullanır", audience: "participant", optional: false },
  { kind: "reminder_5d", label: "Hatırlatma: 5 gün kala", when: "Seminerden 5 gün önce", audience: "participant", optional: true },
  { kind: "reminder_3d", label: "Hatırlatma: 3 gün kala", when: "3 gün önce (paylaşım linkiyle)", audience: "participant", optional: true },
  { kind: "reminder_24h", label: "Hatırlatma: 1 gün kala", when: "1 gün önce", audience: "participant", optional: true },
  { kind: "reminder_1h", label: "Hatırlatma: 1 saat kala", when: "1 saat önce", audience: "participant", optional: true },
  { kind: "starting_now", label: "Başlıyoruz", when: "Toplantı girişi açılınca", audience: "participant", optional: true },
  { kind: "reminder_waiting", label: "Sizi bekliyoruz", when: "Başlangıçtan X dk sonra, henüz girmeyenlere", audience: "participant", optional: true },
  { kind: "reminder_missed", label: "Sizi göremedik", when: "Seminer bitince, hiç girmeyenlere (randevu linkiyle)", audience: "participant", optional: true },
  { kind: "consultant_notice", label: "Danışmana yeni katılımcı bildirimi", when: "Danışmanın linkiyle kayıt olunca veya havuzdan/elle danışmana atanınca (danışmanın e-postasına; boşsa gitmez)", audience: "consultant", optional: true },
  { kind: "footer", label: "Alt bilgi (tüm e-postalar)", when: "Katılımcı e-postalarının altında: WhatsApp kanalı ve abonelikten çıkma linkleri", audience: "layout", optional: false },
] as const satisfies readonly TemplateKindInfo[];

export type TemplateKind = (typeof TEMPLATE_KINDS)[number]["kind"];

/** Built-in kinds plus reminder steps added in the schedule (reminder_x<id>). */
export function isTemplateKind(k: string | null | undefined): k is TemplateKind {
  return !!k && (TEMPLATE_KINDS.some((x) => x.kind === k) || CUSTOM_KIND_RE.test(k));
}

/** Info for any kind, including added reminder steps (label from their timing). */
export function kindInfo(kind: string, steps: ReminderStep[] = []): TemplateKindInfo {
  const step = steps.find((s) => s.kind === kind);
  const builtIn = TEMPLATE_KINDS.find((x) => x.kind === kind) as TemplateKindInfo | undefined;
  if (step) return { kind, label: `Hatırlatma: ${beforeLabel(step.beforeMin).replace(/ önce$/, " kala")}`, when: `Seminerden ${beforeLabel(step.beforeMin)}`, audience: "participant", optional: true };
  if (builtIn) return builtIn;
  return { kind, label: "Hatırlatma (takvimde değil)", when: "Takvimde olmadığı için gönderilmiyor", audience: "participant", optional: true };
}

/**
 * The emails of one schedule, in send order: confirmation, the reminder steps (earliest first), then
 * starting / waiting / missed and any non-participant kinds (e.g. consultant notices).
 */
export function kindsForSchedule(steps: ReminderStep[]): TemplateKindInfo[] {
  const all = TEMPLATE_KINDS as readonly TemplateKindInfo[];
  const isStep = (k: string) => k.startsWith("reminder_") && k !== "reminder_waiting" && k !== "reminder_missed";
  const first = all.filter((k) => k.kind === "confirmation");
  const rest = all.filter((k) => k.kind !== "confirmation" && !isStep(k.kind));
  return [...first, ...steps.map((s) => kindInfo(s.kind, steps)), ...rest];
}

export type PlaceholderInfo = { key: string; label: string; html?: boolean };

/** Placeholders available in participant emails (shown in the editor). */
export const PARTICIPANT_PLACEHOLDERS: PlaceholderInfo[] = [
  { key: "name", label: "Kişinin adı" },
  { key: "full_name", label: "Ad soyad" },
  { key: "title", label: "Seminer adı" },
  { key: "date", label: "Tarih ve saat (Almanya)" },
  { key: "date_local", label: "Kişinin kendi saatiyle (farklıysa, yoksa boş)" },
  { key: "date_box", label: "Tarih kutusu (Almanya + yerel saat)", html: true },
  { key: "link", label: "Kişisel katılım linki" },
  { key: "open_min", label: "Girişin kaç dk önce açıldığı" },
  { key: "share_link", label: "Kişinin kendi davet linki (arkadaşlarına göndermesi için; gelenler aynı danışmana yazılır)" },
  { key: "seminar_link", label: "Seminerin genel kayıt linki (danışmansız, havuza düşer)" },
  { key: "consultant", label: "Atanan danışmanın adı (yoksa boş)" },
  { key: "whatsapp_link", label: "WhatsApp kanal linki (yoksa boş)" },
  { key: "whatsapp_box", label: "WhatsApp kanalı kutusu (kanal yoksa görünmez)", html: true },
  { key: "brand", label: "Marka adı" },
  { key: "erstinformation_link", label: "Erstinformation linki" },
];

/** Placeholders for emails to consultants (e.g. new participant notice). */
export const CONSULTANT_PLACEHOLDERS: PlaceholderInfo[] = [
  { key: "consultant", label: "Danışmanın adı" },
  { key: "name", label: "Katılımcı(lar)ın adı" },
  { key: "count", label: "Yeni katılımcı sayısı" },
  { key: "title", label: "Seminer adı" },
  { key: "date", label: "Tarih ve saat (Almanya)" },
  { key: "link", label: "Danışmanın kendi davet linki" },
  { key: "participants", label: "Katılımcı tablosu (e-posta/telefon yalnızca iletişim izni olanlar için)", html: true },
  { key: "via", label: "Nasıl geldi (davet linki / havuz / yönetici)" },
  { key: "consent_note", label: "İzinsiz katılımcı uyarısı (herkesin izni varsa boş)", html: true },
  { key: "brand", label: "Marka adı" },
];

/** Extra values available in the footer (and in every body, for custom placements). */
export const FOOTER_PLACEHOLDERS: PlaceholderInfo[] = [
  { key: "whatsapp_box", label: "WhatsApp kanalı kutusu", html: true },
  { key: "whatsapp_link", label: "WhatsApp kanalı linki" },
  { key: "unsubscribe_links", label: "Abonelikten çıkma linkleri", html: true },
  { key: "unsubscribe_url", label: "Tüm e-postalardan çıkma linki" },
  { key: "unsubscribe_category_url", label: "Bu türden çıkma linki" },
  { key: "category", label: "E-postanın türü" },
  { key: "brand", label: "Marka adı" },
];

export function placeholdersFor(kind: string): PlaceholderInfo[] {
  if (kind === "footer") return FOOTER_PLACEHOLDERS;
  const info = TEMPLATE_KINDS.find((k) => k.kind === kind) as TemplateKindInfo | undefined;
  return info?.audience === "consultant" ? CONSULTANT_PLACEHOLDERS : PARTICIPANT_PLACEHOLDERS;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const BUTTON_STYLE = "background:#c8553d;color:#fff;text-decoration:none;padding:14px 24px;border-radius:8px;font-weight:bold;display:inline-block";
const P = 'style="font-size:16px"';

export function buttonHtml(label: string, href = "{link}") {
  return `<p style="margin:24px 0"><a href="${href}" style="${BUTTON_STYLE}">${esc(label)}</a></p>`;
}

/** Built-in subject + body for each kind, written as an editable template (placeholders not filled). */
export function defaultTemplate(kind: string, locale: string): { subject: string; html: string } {
  const d: Dict = t(locale);
  const p = (s: string) => `<p ${P}>${esc(s)}</p>`;
  const hello = p(d.emailHello);
  const when = "{date_box}";
  const linkIntro = `<p style="font-size:15px;margin-top:24px">${esc(d.emailLinkIntro.replace("{min}", "{open_min}"))}</p>`;
  const linkLine = `<p style="font-size:13px;color:#52525b;word-break:break-all">{link}</p>`;
  const body = (...parts: string[]) => parts.filter(Boolean).join("\n");
  switch (kind) {
    case "reminder_5d":
      return { subject: d.reminderSubject5, html: body(hello, p(d.reminderBody5), p(d.reminderExtra5), when, linkIntro, buttonHtml(d.emailButton), linkLine) };
    case "reminder_3d":
      return {
        subject: d.reminderSubject3,
        html: body(hello, p(d.reminderBody3), `<p ${P}>${esc(d.reminderExtra3)} <a href="{share_link}" style="color:#c8553d">{share_link}</a></p>`, when, linkIntro, buttonHtml(d.emailButton), linkLine),
      };
    case "reminder_24h":
      return { subject: d.reminderSubject24, html: body(hello, p(d.reminderBody24), p(d.reminderExtra24), when, linkIntro, buttonHtml(d.emailButton), linkLine) };
    case "reminder_1h":
      return { subject: d.reminderSubject1, html: body(hello, p(d.reminderBody1), p(d.reminderExtra1), when, linkIntro, buttonHtml(d.emailButton), linkLine) };
    case "starting_now":
      return { subject: d.startingSubject, html: body(hello, p(d.startingBody), when, buttonHtml(d.startingButton), linkLine) };
    case "reminder_waiting":
      return { subject: d.waitingSubject, html: body(hello, p(d.waitingBody), p(d.waitingExtra), buttonHtml(d.waitingButton), linkLine) };
    case "reminder_missed":
      return { subject: d.missedSubject, html: body(hello, p(d.missedBody), p(d.missedExtra), buttonHtml(d.missedButton), linkLine) };
    case "consultant_notice":
      return {
        subject: d.consultantSubject,
        html: body(
          p(d.consultantHello),
          p(d.consultantBody),
          `<p style="font-size:14px;color:#52525b;margin:16px 0 4px">{title} · {date}</p>`,
          `<p style="font-size:14px;color:#52525b;margin:0">${esc(d.consultantColVia)}: <b>{via}</b></p>`,
          "{participants}",
          "{consent_note}",
          `<p style="font-size:14px;margin-top:20px">${esc(d.consultantLinkIntro)}</p>`,
          buttonHtml(d.consultantButton),
          linkLine,
          `<p style="font-size:12px;color:#71717a">${esc(d.consultantFooter)}</p>`,
        ),
      };
    case "footer":
      return { subject: "", html: body("{whatsapp_box}", "{unsubscribe_links}") };
    default:
      if (CUSTOM_KIND_RE.test(kind))
        return { subject: d.reminderSubjectCustom, html: body(hello, p(d.reminderBody), p(d.reminderExtraCustom), when, linkIntro, buttonHtml(d.emailButton), linkLine) };
      return {
        subject: d.emailSubject,
        html: body(hello, p(d.emailBody), when, linkIntro, buttonHtml(d.emailButton), linkLine, `<p style="font-size:14px">${esc(d.emailCalendar)}</p>`, `<p style="font-size:13px;color:#52525b">${esc(d.erstInfoNote)} <a href="{erstinformation_link}" style="color:#52525b">${esc(d.erstInfoLink)}</a></p>`),
      };
  }
}

export function tenantTemplateKey(locale: string, kind: string): string {
  return `${locale === "de" ? "de" : "tr"}:${kind === "resend" ? "confirmation" : kind}`;
}

export type ResolvedTemplate = { subject: string; html: string; off: boolean; source: "seminar" | "tenant" | "default" };

/** Seminar template, else tenant default for the seminar's language, else built-in. Fields resolve one by one. */
export function resolveTemplate(
  kind: string,
  locale: string,
  tenantTemplates: EmailTemplates | null | undefined,
  seminarTemplates?: EmailTemplates | null,
): ResolvedTemplate {
  const k = kind === "resend" ? "confirmation" : kind;
  const base = defaultTemplate(k, locale);
  const ten = tenantTemplates?.[tenantTemplateKey(locale, k)] ?? {};
  const sem = seminarTemplates?.[k] ?? {};
  const pick = (f: "subject" | "html") => sem[f]?.trim() || ten[f]?.trim() || base[f];
  const has = (x: EmailTemplate) => !!(x.subject?.trim() || x.html?.trim() || x.off !== undefined);
  const source = has(sem) ? "seminar" : has(ten) ? "tenant" : "default";
  const optional = k !== "confirmation" && ((TEMPLATE_KINDS.find((x) => x.kind === k) as TemplateKindInfo | undefined)?.optional ?? CUSTOM_KIND_RE.test(k));
  const off = optional && (sem.off ?? ten.off ?? false);
  return { subject: pick("subject"), html: pick("html"), off, source };
}

/** Values for one email. `text` values are escaped when put into HTML; `html` values are inserted as they are. */
export type TemplateVars = Record<string, { text: string; html?: string }>;

/** Fill {placeholders} in an HTML body. Unknown placeholders stay visible, so typos are noticed in the preview. */
export function fillHtml(html: string, vars: TemplateVars): string {
  return html.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = vars[k];
    if (!v) return m;
    return v.html ?? esc(v.text);
  });
}

export function fillSubject(subject: string, vars: TemplateVars): string {
  return subject
    .replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] ? vars[k].text : m))
    .replace(/[\r\n]+/g, " ")
    .trim();
}

/** Remove what email clients block anyway and what must never run in the admin preview. */
export function sanitizeTemplateHtml(html: string): string {
  return html
    .replace(/<\s*(script|iframe|object|embed|form|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|iframe|object|embed|link|meta|base)[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
    .slice(0, 50_000);
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " ", apos: "'" };

/** Plain-text part of the email, derived from the filled HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, inner: string) => {
      const label = inner.replace(/<[^>]+>/g, "").trim();
      const h = href.replace(/&amp;/g, "&");
      return !label || label === h || label.replace(/&amp;/g, "&") === h ? h : `${label}: ${h}`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|table)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#?\w+);/g, (m, e: string) => ENT[e] ?? m)
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A footer must always let people leave: add the links when an edited footer dropped them. */
export function ensureUnsubscribe(footerHtml: string): string {
  return /\{unsubscribe_(links|url)\}/.test(footerHtml) ? footerHtml : `${footerHtml}\n{unsubscribe_links}`;
}

/** Small grey line with "leave this type" (when the email has one) and "leave all" links. */
export function unsubscribeLinksHtml(locale: string, urls: { all: string; category?: string | null; categoryLabel?: string | null }): string {
  const de = locale === "de";
  const a = (href: string, label: string) => `<a href="${esc(href)}" style="color:#71717a;text-decoration:underline">${esc(label)}</a>`;
  const parts = [
    urls.category && urls.categoryLabel ? a(urls.category, de ? `Keine „${urls.categoryLabel}“ mehr` : `"${urls.categoryLabel}" almak istemiyorum`) : "",
    a(urls.all, de ? "Von allen E-Mails abmelden" : "Tüm e-postalardan çık"),
  ].filter(Boolean);
  return `<p style="font-size:12px;color:#71717a;margin:16px 0 0">${parts.join(" · ")}</p>`;
}

/** The fixed frame around every email body: card layout + (editable) footer + legal links. */
export function wrapLayout(bodyHtml: string, footer: { text: string; appUrl: string; brand: string; html?: string }): string {
  const a = (path: string, label: string) => `<a href="${footer.appUrl}${path}" style="color:#71717a">${label}</a>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;padding:32px">
<tr><td>
${bodyHtml}
${footer.html ?? ""}
<hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
<p style="font-size:12px;color:#71717a">${esc(footer.text)} ${esc(footer.brand)}<br>
${a("/impressum", "Impressum")} · ${a("/datenschutz", "Datenschutz")} · ${a("/erstinformation", "Erstinformation")}</p>
</td></tr></table></td></tr></table></body></html>`;
}

/** Ready-made HTML blocks behind {date_box} and {whatsapp_box}. */
export function dateBoxHtml(d: Dict, whenBase: string, whenLocal: string | null): string {
  return `<p style="font-size:14px;color:#52525b;margin:24px 0 4px">${esc(d.emailWhen)}</p>
<p style="font-size:16px;font-weight:bold;margin:0">${esc(whenBase)}</p>${whenLocal ? `\n<p style="font-size:15px;margin:4px 0 0">${esc(whenLocal)}</p>` : ""}`;
}

export function whatsappBoxHtml(d: Dict, url: string | null): string {
  if (!url) return "";
  return `<table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;background:#f0faf3;border-radius:10px"><tr><td style="padding:18px 20px">
<p style="font-size:15px;font-weight:bold;margin:0 0 6px">${esc(d.whatsappChannelTitle)}</p>
<p style="font-size:14px;margin:0 0 14px;color:#3f3f46">${esc(d.whatsappChannelText)}</p>
<a href="${esc(url)}" style="background:#25d366;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold;display:inline-block;font-size:14px">${esc(d.whatsappChannelButton)}</a>
</td></tr></table>`;
}

