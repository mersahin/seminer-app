import { PublicShell } from "@/components/PublicShell";
import { getTenant } from "@/lib/data";

export const metadata = { title: "Impressum" };

export default async function Impressum() {
  const tenant = await getTenant();
  const l = tenant.legal;
  return (
    <PublicShell locale="de">
      <article className="card prose space-y-3 text-sm">
        <h1 className="text-2xl font-bold">Impressum</h1>
        <p className="font-semibold">Angaben gemäß § 5 DDG</p>
        <p className="text-xs text-zinc-500">
          Statusbezogene Erstinformation für Versicherungs- und Darlehensvermittlung: <a href="/erstinformation" className="underline">Erstinformation</a>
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
      </article>
    </PublicShell>
  );
}
