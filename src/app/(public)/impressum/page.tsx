import { PublicShell } from "@/components/PublicShell";
import { getTenant } from "@/lib/data";
import { erstinformation } from "@/lib/legal";

export const metadata = { title: "Impressum" };

export default async function Impressum() {
  const tenant = await getTenant();
  const l = tenant.legal;
  const erst = erstinformation(tenant);
  return (
    <PublicShell locale="de">
      <article className="card prose space-y-3 text-sm">
        <h1 className="text-2xl font-bold">Impressum</h1>
        <p className="font-semibold">Angaben gemäß § 5 DDG</p>
        <p className="text-xs text-zinc-500">
          Die statusbezogene Erstinformation finden Sie <a href="#erstinformation" className="underline">unten auf dieser Seite</a> und als{" "}
          <a href="/erstinformation" className="underline">eigene Seite</a>.
        </p>
        <p className="whitespace-pre-line">
          {l.companyName ?? tenant.name}
          {"\n"}
          {l.address ?? "[Anschrift wird ergänzt]"}
        </p>
        {l.representative && <p>Vertreten durch: {l.representative}</p>}
        <p>
          Kontakt: {l.email ?? "[E-Mail]"}
          {l.phone ? ` · Tel. ${l.phone}` : ""}
        </p>
        {l.register && <p>Registereintrag: {l.register}</p>}
        {l.vatId && <p>USt-IdNr.: {l.vatId}</p>}
        {l.permits && (
          <>
            <p className="pt-2 font-semibold">Erlaubnisse und Aufsichtsbehörde</p>
            <p className="whitespace-pre-line">{l.permits}</p>
          </>
        )}
        <p className="pt-2 font-semibold">Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</p>
        <p>{(l.representative ?? l.companyName ?? tenant.name).replace(/\s*\(.*\)$/, "")}, Anschrift wie oben</p>
        <p className="pt-2 font-semibold">Verbraucherstreitbeilegung</p>
        <p className="whitespace-pre-line">{l.disputeResolution ?? "Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen."}</p>

        <section id="erstinformation" className="scroll-mt-6 space-y-2 border-t border-ink/10 pt-4">
          <h2 className="text-xl font-bold">Erstinformation</h2>
          <p className="text-zinc-600">Statusbezogene Informationen beim ersten Geschäftskontakt gemäß § 15 VersVermV und § 13 ImmVermV.</p>
          {erst.map((x, i) => (
            <div key={i} className="space-y-1">
              {x.heading && <p className="pt-2 font-semibold">{x.heading}</p>}
              {x.paragraphs.map((t, j) => (
                <p key={j} className="whitespace-pre-line">{t}</p>
              ))}
            </div>
          ))}
        </section>
      </article>
    </PublicShell>
  );
}
