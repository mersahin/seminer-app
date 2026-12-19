import { PublicShell } from "@/components/PublicShell";
import { getTenant } from "@/lib/data";
import { contactTeam } from "@/lib/legal";
import { CONSENT_VERSION } from "@/lib/registration";

export const metadata = { title: "Datenschutzerklärung" };

/**
 * Privacy policy for the data flows of this app (registration, emails, redirects, consultants).
 * Written to the app's actual behaviour; have it reviewed by a data protection professional.
 */
function H({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-4 text-lg font-semibold">{children}</h2>;
}
function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="pt-2 font-semibold">{children}</h3>;
}

export default async function Datenschutz() {
  const tenant = await getTenant();
  const l = tenant.legal;
  const company = l.companyName ?? tenant.name;
  const mail = l.email ?? "[E-Mail]";
  const team = contactTeam(tenant);
  const stand = new Date(`${CONSENT_VERSION}T12:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
  return (
    <PublicShell locale="de">
      <article className="card space-y-2 text-sm leading-relaxed">
        <h1 className="text-2xl font-bold">Datenschutzerklärung</h1>
        <p className="text-xs text-zinc-500">Stand: {stand}</p>
        <p>
          Mit dieser Datenschutzerklärung informieren wir Sie gemäß Art. 13 und 14 der Datenschutz-Grundverordnung (DSGVO) darüber, welche
          personenbezogenen Daten wir verarbeiten, wenn Sie sich zu einem unserer Online-Seminare anmelden oder unsere Seminar-Links aufrufen,
          zu welchen Zwecken dies geschieht und welche Rechte Sie haben.
        </p>

        <H>1. Verantwortlicher</H>
        <p className="whitespace-pre-line">
          {company}
          {"\n"}
          {l.address ?? "[Anschrift]"}
          {l.representative ? `\nVertreten durch: ${l.representative}` : ""}
          {"\n"}E-Mail: {mail}
          {l.phone ? ` · Telefon: ${l.phone}` : ""}
        </p>
        {l.dpoContact ? <p>Datenschutzbeauftragter: {l.dpoContact}</p> : <p>Bei Fragen zum Datenschutz erreichen Sie uns unter {mail}.</p>}

        <H>2. Welche Daten wir verarbeiten</H>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Anmeldedaten:</b> Vor- und Nachname, E-Mail-Adresse, gegebenenfalls Telefonnummer sowie Ihre Angaben in weiteren Formularfeldern.</li>
          <li><b>Einwilligungen:</b> Zeitpunkt und Fassung Ihrer Einwilligungen sowie Ihre Auswahl bei den optionalen Einwilligungen.</li>
          <li><b>Organisationsdaten:</b> der Berater, über dessen Link Sie sich angemeldet haben oder dem Sie zugeteilt wurden; Ihre Zeitzone (zur Anzeige der Ortszeit); Ihr persönlicher Teilnahmelink.</li>
          <li><b>Nutzungsdaten der Seminar-Links:</b> Zeitpunkt des Aufrufs, Link-Art und Weiterleitungsziel (z. B. „Seminar“, „Terminbuchung“). Eine IP-Adresse oder ein Browser-Fingerabdruck wird dabei nicht gespeichert.</li>
          <li><b>E-Mail-Versanddaten:</b> Versandzeitpunkt und Zustellstatus der E-Mails, die wir Ihnen senden.</li>
        </ul>

        <H>3. Zwecke und Rechtsgrundlagen</H>
        <H3>a) Seminaranmeldung und Durchführung</H3>
        <p>
          Wir verarbeiten Ihre Anmeldedaten, um Ihre Teilnahme am kostenlosen Online-Seminar zu ermöglichen: Bestätigung mit Kalendereintrag und
          persönlichem Teilnahmelink, Erinnerungen vor dem Seminar, Weiterleitung in die Videokonferenz sowie eine Nachricht, falls Sie nicht
          teilnehmen konnten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Durchführung der von Ihnen gewünschten Seminarteilnahme) sowie
          Ihre Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO.
        </p>
        <H3>b) Zuordnung zu einem Berater und kostenloses Erstgespräch</H3>
        <p>
          Zu jedem Seminar gehört das Angebot eines kostenlosen, unverbindlichen Beratungsgesprächs. Dazu ordnen wir Ihre Anmeldung einem Berater zu
          und leiten Sie nach dem Seminar über Ihren Link zu dessen Terminbuchung weiter. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO; die
          Auswertung, welcher Berater wie viele Anmeldungen betreut, beruht auf unserem berechtigten Interesse an der Organisation unseres
          Vertriebs (Art. 6 Abs. 1 lit. f DSGVO).
        </p>
        <p>
          Nutzt der Berater Calendly, hängen wir an den Buchungslink eine zufällige Kennung Ihrer Anmeldung an (keinen Namen und keine E-Mail-Adresse).
          Buchen oder stornieren Sie dort einen Termin, teilt Calendly uns dies zusammen mit der Kennung, Ihrer bei der Buchung angegebenen
          E-Mail-Adresse und der Terminzeit mit. So sehen wir, ob das Beratungsgespräch vereinbart wurde (Art. 6 Abs. 1 lit. b und f DSGVO).
          Wir speichern dazu nur den Zeitpunkt der Buchung, die Terminzeit und gegebenenfalls die Stornierung bei Ihrer Anmeldung.
        </p>
        <p>
          Wenn wir Sie nach dem Seminar kontaktieren, halten wir intern fest, wie der Stand ist (z. B. „Gespräch geführt“, Wiedervorlagedatum) und notieren
          kurz das Besprochene. Diese Notizen sieht nur unser Team; sie werden zusammen mit Ihrer letzten Anmeldung gelöscht (Art. 6 Abs. 1 lit. b und f DSGVO).
        </p>
        <p>
          Nach Ablauf der Terminbuchungsphase (in der Regel etwa 30 Stunden nach Seminarende) können Ihre Links stattdessen zu einem WhatsApp-Chat mit unserem Büro weiterleiten.
          WhatsApp öffnet sich dann mit einer vorausgefüllten Nachricht, die das Seminar, Ihren Berater und gegebenenfalls Ihren Namen und Ihren
          persönlichen Code nennt, damit wir Ihre Anfrage zuordnen können. Die Nachricht wird nur verschickt, wenn Sie sie selbst absenden.
        </p>
        <H3>c) Kontaktaufnahme nach der Anmeldung (optional)</H3>
        <p>
          Wenn Sie bei der Anmeldung das entsprechende optionale Kästchen angekreuzt haben, dürfen {team} Sie nach dem Seminar per E-Mail,
          Telefon oder WhatsApp kontaktieren, um Ihnen ein persönliches Beratungsgespräch anzubieten, Sie an Seminare zu erinnern und Sie
          über künftige Seminare zu informieren. Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 7 Abs. 2 UWG). Die
          Einwilligung ist freiwillig und keine Voraussetzung für die Seminarteilnahme. Sie können sie jederzeit mit Wirkung für die Zukunft
          widerrufen, z. B. per E-Mail an {mail} oder durch die Antwort „STOP“ auf eine WhatsApp-Nachricht.
        </p>
        <H3>d) Sicherheit und Missbrauchsschutz</H3>
        <p>
          Zum Schutz des Anmeldeformulars vor automatisierten Anfragen nutzen wir Cloudflare Turnstile und begrenzen die Anzahl der Aufrufe
          pro Zeitraum. Sicherheitsrelevante Vorgänge protokollieren wir ohne Klartext-IP-Adresse (nur als monatlich wechselnder, verschlüsselter
          Prüfwert). Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO).
        </p>
        <H3>e) Kontakt per E-Mail</H3>
        <p>
          Wenn Sie uns per E-Mail schreiben (z. B. an {mail} oder als Antwort auf eine unserer E-Mails), speichern wir Ihre Nachricht mit
          Absender, Betreff, Inhalt und Zeitpunkt in unserem Verwaltungssystem und leiten sie an die zuständigen Mitarbeiter weiter, um Ihre
          Anfrage zu beantworten. Ist Ihre E-Mail-Adresse bereits für ein Seminar angemeldet, ordnen wir die Nachricht dieser Anmeldung zu.
          Dateianhänge werden im Verwaltungssystem nicht gespeichert (nur Dateiname und Größe). Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO,
          soweit Ihre Anfrage die Seminarteilnahme oder eine Beratung betrifft, im Übrigen unser berechtigtes Interesse an der Beantwortung
          von Anfragen (Art. 6 Abs. 1 lit. f DSGVO).
        </p>
        <H3>f) Gesetzliche Pflichten</H3>
        <p>
          Soweit gesetzliche Aufbewahrungs- oder Nachweispflichten bestehen, z. B. für den Nachweis erteilter Einwilligungen, verarbeiten wir die
          dafür erforderlichen Daten nach Art. 6 Abs. 1 lit. c DSGVO bzw. Art. 7 Abs. 1 DSGVO.
        </p>

        <H>4. Pflichtangaben und automatisierte Entscheidungen</H>
        <p>
          Name und E-Mail-Adresse sind für die Anmeldung erforderlich; ohne sie können wir Ihnen keinen Teilnahmelink senden. Alle weiteren
          Angaben sind freiwillig, soweit sie nicht als Pflichtfeld gekennzeichnet sind. Eine automatisierte Entscheidungsfindung einschließlich
          Profiling nach Art. 22 DSGVO findet nicht statt; die Zuteilung zu einem Berater dient nur der Organisation.
        </p>

        <H>5. Empfänger</H>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Berater:</b> Der Ihnen zugeordnete Berater unseres Teams erhält Ihre Anmeldedaten, um Ihnen das Beratungsgespräch anzubieten. Alle Berater sind zur Vertraulichkeit verpflichtet.</li>
          <li><b>Cloudflare, Inc.</b> (USA; Hosting und Auslieferung der Anwendung, Cloudflare Turnstile). Auftragsverarbeitungsvertrag, EU-US Data Privacy Framework und EU-Standardvertragsklauseln.</li>
          <li><b>Neon, Inc.</b> (Datenbank; Serverstandort Frankfurt am Main). Auftragsverarbeitungsvertrag und EU-Standardvertragsklauseln.</li>
          <li><b>SMTP2GO Ltd.</b> (Neuseeland; E-Mail-Versand über Server in der EU). Auftragsverarbeitungsvertrag; für Neuseeland besteht ein Angemessenheitsbeschluss der EU-Kommission.</li>
          <li><b>Brevo GmbH</b>, Köpenicker Straße 126, 10179 Berlin (E-Mail-Versand, Ausweichdienst). Auftragsverarbeitungsvertrag; Verarbeitung in der EU.</li>
          <li><b>WhatsApp Ireland Ltd. / Meta Platforms Ireland Ltd.</b>, nur wenn Sie in Nachrichten per WhatsApp eingewilligt haben oder uns selbst über WhatsApp schreiben. Dabei kann eine Übermittlung in die USA stattfinden (EU-US Data Privacy Framework).</li>
          <li><b>Videokonferenz- und Terminbuchungsdienste</b> (z. B. Zoom, Google Meet, Microsoft Teams, Calendly), auf die wir Sie weiterleiten: Diese verarbeiten Ihre Daten in eigener Verantwortung nach ihren Datenschutzhinweisen, sobald Sie deren Seite aufrufen.</li>
        </ul>

        <H>6. Übermittlung in Drittländer</H>
        <p>
          Eine Übermittlung in Länder außerhalb der EU bzw. des EWR erfolgt nur an die oben genannten Dienstleister und nur auf Grundlage eines
          Angemessenheitsbeschlusses (EU-US Data Privacy Framework, Art. 45 DSGVO) oder von EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO).
        </p>

        <H>7. Speicherdauer</H>
        <ul className="list-disc space-y-1 pl-5">
          <li>Anmeldedaten: bis spätestens 12 Monate nach dem Seminar, danach werden sie gelöscht.</li>
          <li>Daten zur optionalen Kontaktaufnahme: bis zu Ihrem Widerruf, längstens 24 Monate nach der letzten Teilnahme oder dem letzten Kontakt.</li>
          <li>Nachweis erteilter Einwilligungen: für die Dauer der Verarbeitung und danach bis zum Ablauf der Verjährungsfrist (3 Jahre).</li>
          <li>Link-Statistiken: 90 Tage; Sicherheitsprotokolle: 12 Monate.</li>
          <li>E-Mails an uns: im Verwaltungssystem 12 Monate nach der letzten Nachricht der Unterhaltung; handels- und steuerrechtliche Aufbewahrungspflichten bleiben unberührt.</li>
        </ul>
        <p>Längere Aufbewahrung erfolgt nur, wenn gesetzliche Pflichten dies verlangen.</p>

        <H>8. Cookies und Tracking</H>
        <p>
          Wir setzen nur ein technisch notwendiges Cookie, das Ihre Anmeldung für das jeweilige Seminar wiedererkennt (§ 25 Abs. 2 Nr. 2 TDDDG).
          Wir verwenden keine Werbe- oder Analyse-Cookies und binden keine Tracking-Skripte Dritter ein.
        </p>

        <H>9. Ihre Rechte</H>
        <p>
          Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18)
          und Datenübertragbarkeit (Art. 20). Eine erteilte Einwilligung können Sie jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3
          DSGVO); die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung bleibt unberührt. Eine formlose Nachricht an {mail} genügt.
        </p>
        <p className="rounded-lg border border-ink/15 p-3">
          <b>Widerspruchsrecht (Art. 21 DSGVO):</b> Soweit wir Daten auf Grundlage berechtigter Interessen (Art. 6 Abs. 1 lit. f DSGVO) verarbeiten,
          können Sie aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen. Einer Verarbeitung zu Zwecken der
          Direktwerbung können Sie jederzeit ohne Angabe von Gründen widersprechen.
        </p>
        <p>
          Sie haben außerdem das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren (Art. 77 DSGVO)
          {l.dataAuthority ? `; für uns zuständig ist: ${l.dataAuthority}` : ""}.
        </p>

        <H>10. Änderungen</H>
        <p>
          Wir passen diese Datenschutzerklärung an, wenn sich unsere Verarbeitung oder die Rechtslage ändert. Es gilt die jeweils hier
          veröffentlichte Fassung.
        </p>
      </article>
    </PublicShell>
  );
}
