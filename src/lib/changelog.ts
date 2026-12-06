export type Inline = { kind: "text" | "bold" | "code" | "issue"; value: string };
export type ChangeItem = { inline: Inline[]; children: ChangeItem[] };
export type ChangeDay = { date: string; items: ChangeItem[] };

/** Splits a line into text, **bold**, `code` and #123 issue references. */
export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|(?<![\w&])#(\d+)\b/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ kind: "text", value: s.slice(last, m.index) });
    if (m[1] != null) out.push({ kind: "bold", value: m[1] });
    else if (m[2] != null) out.push({ kind: "code", value: m[2] });
    else out.push({ kind: "issue", value: m[3] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ kind: "text", value: s.slice(last) });
  return out;
}

/** Parses the repo CHANGELOG.md: "## YYYY-MM-DD" sections with (nested) "- " bullets. */
export function parseChangelog(md: string): ChangeDay[] {
  const days: ChangeDay[] = [];
  let day: ChangeDay | null = null;
  const stack: { indent: number; item: ChangeItem }[] = [];
  for (const raw of md.split(/\r?\n/)) {
    const h = raw.match(/^##\s+(.+?)\s*$/);
    if (h) {
      day = { date: h[1], items: [] };
      days.push(day);
      stack.length = 0;
      continue;
    }
    if (!day) continue;
    const b = raw.match(/^(\s*)[-*]\s+(.*)$/);
    if (b) {
      const indent = b[1].length;
      const item: ChangeItem = { inline: parseInline(b[2]), children: [] };
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      if (stack.length) stack[stack.length - 1].item.children.push(item);
      else day.items.push(item);
      stack.push({ indent, item });
      continue;
    }
    // continuation line of the previous bullet
    const cont = raw.trim();
    if (cont && stack.length) {
      const it = stack[stack.length - 1].item;
      it.inline.push({ kind: "text", value: " " }, ...parseInline(cont));
    }
  }
  return days;
}

const MONTHS_TR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const DAYS_TR = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

/** "2026-12-06" -> "6 Aralık 2026, Pazar"; anything else is returned unchanged. */
export function formatDayTr(date: string): string {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return date;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${+m[3]} ${MONTHS_TR[+m[2] - 1]} ${m[1]}, ${DAYS_TR[d.getUTCDay()]}`;
}
