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
      </article>
    </PublicShell>
  );
}
