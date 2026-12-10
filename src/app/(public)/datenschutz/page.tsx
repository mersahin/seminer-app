import { PublicShell } from "@/components/PublicShell";
import { getTenant } from "@/lib/data";

export const metadata = { title: "Datenschutzerklärung" };

/**
 * DRAFT privacy policy covering the data flows of this app. Must be reviewed by a
 * data protection professional before it is relied on.
 */
function H({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-3 text-lg font-semibold">{children}</h2>;
}

export default async function Datenschutz() {
  const tenant = await getTenant();
  const l = tenant.legal;
  const controller = `${l.companyName ?? tenant.name}, ${l.address ?? "[Anschrift]"}, ${l.email ?? "[E-Mail]"}`;
  return (
    <PublicShell locale="de">
      <article className="card space-y-2 text-sm leading-relaxed">
        <h1 className="text-2xl font-bold">Datenschutzerklärung</h1>
        <p className="text-xs text-zinc-500">Stand: Dezember 2026 · Türkçe özet aşağıdadır.</p>

        <H>1. Verantwortlicher</H>
        <p>{controller}</p>
        {l.dpoContact && <p>Datenschutzbeauftragter: {l.dpoContact}</p>}

        <H>2. Welche Daten wir verarbeiten</H>
        <p>
          Bei der Anmeldung zu einem Seminar: Vor- und Nachname, E-Mail-Adresse, optional Telefonnummer und die Angaben in
          weiteren Formularfeldern, Ihre Zeitzone (zur Anzeige der Ortszeit), Zeitpunkt und Version Ihrer Einwilligung sowie
          der Berater, über dessen Link Sie sich angemeldet haben bzw. dem Sie zugeteilt wurden. Beim Aufruf von Seminar-Links
          speichern wir Zeitpunkt, Link-Art und Weiterleitungsziel, jedoch keine IP-Adresse und keinen Browser-Fingerabdruck.
        </p>

        <H>3. Zwecke und Rechtsgrundlagen</H>
        <p>
          Durchführung der Seminaranmeldung, Versand der Bestätigung mit Kalendereintrag und Teilnahmelink, Erinnerungen
          sowie die Möglichkeit, im Anschluss einen Beratungstermin zu vereinbaren (Art. 6 Abs. 1 lit. b DSGVO und Ihre
          Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO). Die Zuordnung zu Beratern und die anonyme Link-Statistik dienen
          unserem berechtigten Interesse an der Organisation und Auswertung unserer Seminare (Art. 6 Abs. 1 lit. f DSGVO).
          E-Mails zu künftigen Seminaren und Erinnerungen per WhatsApp erhalten Sie nur, wenn Sie bei der Anmeldung das optionale Kästchen dafür angekreuzt haben (Art. 6 Abs. 1 lit. a DSGVO); es ist unabhängig von der Einwilligung in die Verarbeitung für die Seminaranmeldung.
          WhatsApp-Erinnerungen gehen nur an eine bei der Anmeldung angegebene Telefonnummer; die Einwilligung können Sie jederzeit widerrufen, z. B. per Antwort
          „STOP“ oder per E-Mail. Für den Versand nutzen wir WhatsApp (WhatsApp Ireland Ltd. / Meta Platforms Ireland Ltd.),
          dabei kann eine Übermittlung in die USA stattfinden (EU-US Data Privacy Framework).
        </p>

        <H>4. Empfänger und Auftragsverarbeiter</H>
        <ul className="list-disc pl-5">
          <li>Cloudflare, Inc. (Hosting/Auslieferung der Anwendung sowie Schutz des Anmeldeformulars vor automatisierten Anfragen mit Cloudflare Turnstile; dabei werden technische Browser- und Verbindungsmerkmale ohne Cookies geprüft, Rechtsgrundlage Art. 6 Abs. 1 lit. f DSGVO), EU-Standardvertragsklauseln / EU-US Data Privacy Framework.</li>
          <li>Neon Inc. (Datenbank, Serverstandort Frankfurt am Main), EU-Standardvertragsklauseln.</li>
          <li>Sendinblue GmbH / Brevo (E-Mail-Versand), Sitz in Deutschland.</li>
          <li>Der Ihnen zugeordnete Berater erhält Ihre Kontaktdaten, um Ihnen einen Termin anzubieten.</li>
          <li>Videokonferenz- und Terminbuchungsdienste, auf die wir weiterleiten, verarbeiten Daten nach ihren eigenen Datenschutzhinweisen.</li>
        </ul>

        <H>5. Speicherdauer</H>
        <p>
          Anmeldedaten löschen wir spätestens 12 Monate nach dem Seminar, Link-Statistiken nach 90 Tagen, sofern keine
          gesetzlichen Aufbewahrungspflichten bestehen oder Sie zuvor die Löschung verlangen.
        </p>

        <H>6. Cookies</H>
        <p>
          Wir setzen nur ein technisch notwendiges Cookie, das Ihre Anmeldung für das jeweilige Seminar wiedererkennt
          (§ 25 Abs. 2 TDDDG). Es gibt kein Tracking, keine Werbe-Cookies und keine Einbindung von Drittanbieter-Skripten.
        </p>

        <H>7. Ihre Rechte</H>
        <p>
          Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und
          Widerspruch (Art. 15–21 DSGVO) sowie das Recht, eine Einwilligung jederzeit mit Wirkung für die Zukunft zu
          widerrufen. Eine formlose E-Mail an {l.email ?? "[E-Mail]"} genügt. Sie können sich außerdem bei einer
          Datenschutz-Aufsichtsbehörde beschweren{l.dataAuthority ? `, für uns zuständig: ${l.dataAuthority}` : ""}.
        </p>

        <H>Türkçe özet</H>
        <p>
          Seminer kaydı için ad, soyad, e-posta, isteğe bağlı telefon ve formdaki diğer bilgileri; saat diliminizi ve onay
          zamanınızı saklarız. Bilgileriniz size atanan danışmanla, randevu sunabilmesi için paylaşılır. IP adresi
          saklanmaz, takip çerezi kullanılmaz. Kayıt verileri seminerden en geç 12 ay sonra silinir. Bilgilerinize erişim,
          düzeltme veya silme talebi için {l.email ?? "[E-posta]"} adresine yazabilirsiniz.
        </p>
      </article>
    </PublicShell>
  );
}
