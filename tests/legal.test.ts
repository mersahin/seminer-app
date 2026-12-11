import { describe, expect, it } from "vitest";
import { contactTeam, erstinformation, parseSections } from "@/lib/legal";

describe("legal helpers", () => {
  it("names the contact team from the representative", () => {
    expect(contactTeam({ name: "Brand", legal: { representative: "Max Muster (Geschäftsführer)" } })).toBe("Max Muster und sein Team");
    expect(contactTeam({ name: "Brand", legal: { contactTeam: "Erika und Team" } })).toBe("Erika und Team");
    expect(contactTeam({ name: "Brand", legal: {} })).toBe("das Team von Brand");
  });
  it("parses admin-written Erstinformation", () => {
    const s = parseSections("## Status\nMakler § 34d\n\nZweiter Absatz\n## Schlichtung\nOmbudsmann");
    expect(s).toEqual([
      { heading: "Status", paragraphs: ["Makler § 34d", "Zweiter Absatz"] },
      { heading: "Schlichtung", paragraphs: ["Ombudsmann"] },
    ]);
  });
  it("builds a default Erstinformation from the Impressum fields", () => {
    const s = erstinformation({ name: "Brand", legal: { companyName: "Firma GmbH", permits: "Versicherungsmakler § 34d" } });
    expect(s.map((x) => x.heading)).toContain("Status und Erlaubnisse");
    expect(s[0].paragraphs[0]).toContain("Firma GmbH");
  });
});
