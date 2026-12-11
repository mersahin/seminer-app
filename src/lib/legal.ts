import type { LegalInfo } from "@/db/schema";

type TenantLike = { name: string; legal: LegalInfo };

/** "Max Muster (Geschäftsführer)" -> "Max Muster" */
export function representativeName(l: LegalInfo): string | null {
  return l.representative?.replace(/\s*\(.*\)\s*$/, "").replace(/^.*Geschäftsführer(in)?:?\s*/i, "").trim() || null;
}

/** Who may contact registrants after sign-up (optional consent). German wording, used in both languages. */
export function contactTeam(t: TenantLike): string {
  const own = t.legal.contactTeam?.trim();
  if (own) return own;
  const rep = representativeName(t.legal);
  return rep ? `${rep} und sein Team` : `das Team von ${t.name}`;
}

export type ErstSection = { heading: string; paragraphs: string[] };

/** Admin text: "## Heading" lines start a section, blank lines separate paragraphs. */
export function parseSections(text: string): ErstSection[] {
  const out: ErstSection[] = [];
  let cur: ErstSection = { heading: "", paragraphs: [] };
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) cur.paragraphs.push(buf.join("\n"));
    buf = [];
  };
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (/^##\s+/.test(line)) {
      flush();
      if (cur.heading || cur.paragraphs.length) out.push(cur);
      cur = { heading: line.replace(/^##\s+/, ""), paragraphs: [] };
    } else if (!line.trim()) flush();
    else buf.push(line);
  }
  flush();
  if (cur.heading || cur.paragraphs.length) out.push(cur);
  return out;
}

const REGISTERSTELLE =
  "Deutsche Industrie- und Handelskammer (DIHK), Breite Straße 29, 10178 Berlin, Telefon 0180 600 585 0 (20 Cent je Anruf aus dem deutschen Festnetz, Mobilfunk höchstens 60 Cent je Anruf), www.vermittlerregister.info";

/**
 * Statusbezogene Erstinformation (§ 15 VersVermV, § 13 ImmVermV) built from the Impressum fields when the
 * admin has not written an own text. Statements on holdings and remuneration are the usual broker wording
 * and must match the firm's actual situation (admin can override the whole text).
 */
export function erstinformation(t: TenantLike): ErstSection[] {
  const l = t.legal;
  if (l.erstinformation?.trim()) return parseSections(l.erstinformation);
  const company = l.companyName ?? t.name;
  const contact = [l.phone ? `Telefon ${l.phone}` : null, l.email ? `E-Mail ${l.email}` : null].filter(Boolean).join(" · ");
  const s: ErstSection[] = [
    { heading: "Wer wir sind", paragraphs: [[company, l.address, contact].filter(Boolean).join("\n"), ...(l.representative ? [`Vertreten durch: ${l.representative}`] : [])] },
  ];
  if (l.permits) s.push({ heading: "Status und Erlaubnisse", paragraphs: l.permits.split(/\n\s*\n/) });
  s.push({ heading: "Gemeinsame Registerstelle nach § 11a Abs. 1 GewO", paragraphs: [REGISTERSTELLE] });
  s.push({
    heading: "Beteiligungen",
    paragraphs: [
      "Wir halten keine unmittelbare oder mittelbare Beteiligung von mehr als 10 % der Stimmrechte oder des Kapitals an einem Versicherungsunternehmen. Kein Versicherungsunternehmen hält eine entsprechende Beteiligung an uns.",
    ],
  });
  s.push({
    heading: "Vergütung",
    paragraphs: [
      "Versicherungen: Für die Vermittlung erhalten wir eine Courtage vom Produktgeber, die in der Prämie enthalten ist. Eine gesonderte Vergütung durch Sie erfolgt nur nach vorheriger Honorarvereinbarung.",
      "Immobiliardarlehen: Wir erhalten ein Entgelt vom Darlehensgeber; Höhe und Einzelheiten werden Ihnen vor Vertragsschluss im ESIS-Merkblatt offengelegt. Wir sind an keinen Darlehensgeber gebunden.",
      "Immobilien: Eine Maklerprovision wird vorab in Textform vereinbart.",
      "Die Teilnahme an unseren Seminaren und das anschließende Erstgespräch sind kostenlos und unverbindlich.",
    ],
  });
  s.push({
    heading: "Beschwerden und Schlichtung",
    paragraphs: [
      `Beschwerden richten Sie bitte an ${company}${l.address ? `, ${l.address.replace(/\n/g, ", ")}` : ""}${l.email ? `, oder per E-Mail an ${l.email}` : ""}. Wir bestätigen den Eingang und antworten unverzüglich.`,
      ...(l.disputeResolution ? l.disputeResolution.split(/\n\s*\n/) : []),
    ],
  });
  return s;
}
