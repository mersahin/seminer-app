import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { getTenant } from "@/lib/data";
import { erstinformation } from "@/lib/legal";

export const metadata = { title: "Erstinformation" };

/** Statusbezogene Erstinformation (§ 15 VersVermV, § 13 ImmVermV): who we are, status, register, holdings, remuneration, complaints. */
export default async function Erstinformation() {
  const tenant = await getTenant();
  const sections = erstinformation(tenant);
  return (
    <PublicShell locale="de">
      <article className="card space-y-3 text-sm leading-relaxed">
        <h1 className="text-2xl font-bold">Erstinformation</h1>
        <p className="text-zinc-600">
          Statusbezogene Informationen beim ersten Geschäftskontakt gemäß § 15 VersVermV und § 13 ImmVermV. Unsere vollständigen
          Anbieterangaben finden Sie im <Link href="/impressum" className="underline">Impressum</Link>.
        </p>
        {sections.map((s, i) => (
          <section key={i} className="space-y-2">
            {s.heading && <h2 className="pt-3 text-lg font-semibold">{s.heading}</h2>}
            {s.paragraphs.map((p, j) => (
              <p key={j} className="whitespace-pre-line">{p}</p>
            ))}
          </section>
        ))}
      </article>
    </PublicShell>
  );
}
