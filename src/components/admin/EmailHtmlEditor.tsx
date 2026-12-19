"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { saveEmailTemplateAction, type FormState } from "@/app/admin/actions";
import { buttonHtml, ensureUnsubscribe, fillHtml, fillSubject, type PlaceholderInfo, type TemplateVars } from "@/lib/email-templates";
import { keepValuesOnSubmit } from "./keepValues";

type Props = {
  scope: "tenant" | "seminar";
  seminarId?: string;
  kind: string;
  locale: string;
  optional: boolean;
  /** The footer has no subject of its own. */
  noSubject?: boolean;
  initial: { subject: string; html: string; off: boolean };
  /** What "Varsayılana dön" / "Seminere özel şablonu kaldır" brings back. */
  fallback: { subject: string; html: string; off: boolean };
  fallbackLabel: string;
  customized: boolean;
  placeholders: PlaceholderInfo[];
  /** Example values for the live preview. */
  previewVars: TemplateVars;
  /** The fixed email frame, split around the body. */
  layout: { before: string; after: string };
};

type Mode = "visual" | "html";

/**
 * HTML email editor: visual mode (formatting toolbar), HTML source mode and a live preview of the real
 * email with example data. Nothing typed is lost on a server error: all values live in component state.
 */
export function EmailHtmlEditor(p: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveEmailTemplateAction, {});
  const [subject, setSubject] = useState(p.initial.subject);
  const [html, setHtml] = useState(p.initial.html);
  const [off, setOff] = useState(p.initial.off);
  const [mode, setMode] = useState<Mode>("visual");
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
  const visual = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLTextAreaElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const lastFocus = useRef<"subject" | "body">("body");

  // Visual editor content is set only when entering visual mode (or on reset), never on each keystroke.
  useEffect(() => {
    if (mode === "visual" && visual.current && visual.current.innerHTML !== html) visual.current.innerHTML = html;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const preview = useMemo(
    () => p.layout.before + fillHtml(p.noSubject ? ensureUnsubscribe(html) : html, p.previewVars) + p.layout.after,
    [html, p.layout, p.previewVars, p.noSubject],
  );
  const previewSubject = fillSubject(subject, p.previewVars);
  const unknown = useMemo(() => {
    const known = new Set(p.placeholders.map((x) => x.key));
    return Array.from(new Set([...(html + subject).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !known.has(k))));
  }, [html, subject, p.placeholders]);

  const syncFromVisual = () => {
    if (visual.current) setHtml(visual.current.innerHTML);
  };

  const exec = (cmd: string, value?: string) => {
    visual.current?.focus();
    document.execCommand(cmd, false, value);
    syncFromVisual();
  };

  /** Insert at the cursor of whichever box was used last (subject, visual or HTML source). */
  const insert = (snippet: string, asHtml = false) => {
    if (lastFocus.current === "subject" && !asHtml) {
      const el = subjectRef.current!;
      const s = el.selectionStart ?? subject.length;
      const e = el.selectionEnd ?? s;
      setSubject(subject.slice(0, s) + snippet + subject.slice(e));
      return;
    }
    if (mode === "visual") {
      visual.current?.focus();
      document.execCommand(asHtml ? "insertHTML" : "insertText", false, snippet);
      syncFromVisual();
    } else {
      const el = source.current!;
      const s = el.selectionStart ?? html.length;
      const e = el.selectionEnd ?? s;
      setHtml(html.slice(0, s) + snippet + html.slice(e));
      requestAnimationFrame(() => {
        el.focus();
        el.selectionStart = el.selectionEnd = s + snippet.length;
      });
    }
  };

  const addLink = () => {
    const url = window.prompt("Link adresi (https://… ya da {link})", "{link}");
    if (!url) return;
    if (mode === "visual") exec("createLink", url);
    else insert(`<a href="${url}" style="color:#c8553d">${url}</a>`, true);
  };
  const addButton = () => {
    const label = window.prompt("Buton yazısı", p.locale === "de" ? "Jetzt teilnehmen" : "Seminere katıl");
    if (!label) return;
    const href = window.prompt("Buton linki ({link} = kişisel katılım linki)", "{link}") || "{link}";
    insert(buttonHtml(label, href), true);
  };

  const restore = () => {
    setSubject(p.fallback.subject);
    setHtml(p.fallback.html);
    setOff(p.fallback.off);
    if (visual.current) visual.current.innerHTML = p.fallback.html;
  };

  const tool = "rounded border border-ink/15 bg-white px-2 py-1 text-sm hover:bg-zinc-100";

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="space-y-4" data-testid="email-editor">
      <input type="hidden" name="scope" value={p.scope} />
      {p.seminarId && <input type="hidden" name="seminarId" value={p.seminarId} />}
      <input type="hidden" name="kind" value={p.kind} />
      <input type="hidden" name="locale" value={p.locale} />
      <input type="hidden" name="html" value={html} />

      {p.optional && (
        <label className="card flex items-center gap-3 text-sm">
          <input type="checkbox" name="off" checked={off} onChange={(e) => setOff(e.target.checked)} />
          <span>
            <b>Bu e-postayı gönderme</b>
            {p.scope === "seminar" ? " (yalnızca bu seminer için)" : " (tüm seminerler için; seminerde ayrıca açılabilir)"}
          </span>
        </label>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="card min-w-0 space-y-3">
          {p.noSubject ? (
            <>
              <input type="hidden" name="subject" value="" />
              <p className="text-sm text-ink-soft">
                Bu alan katılımcılara giden her e-postanın altına eklenir. Abonelikten çıkma linkleri silinse bile otomatik eklenir (yasal zorunluluk).
                Impressum, Datenschutz ve Erstinformation linkleri her zaman en altta durur.
              </p>
            </>
          ) : (
          <div>
            <label className="label" htmlFor="tpl-subject">Konu</label>
            <input
              id="tpl-subject"
              ref={subjectRef}
              className="input"
              name="subject"
              value={subject}
              maxLength={200}
              onChange={(e) => setSubject(e.target.value)}
              onFocus={() => (lastFocus.current = "subject")}
            />
          </div>
          )}

          <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Biçimlendirme">
            <div className="mr-2 inline-flex overflow-hidden rounded border border-ink/15 text-sm">
              <button type="button" className={`px-3 py-1 ${mode === "visual" ? "bg-ink text-cream" : "bg-white"}`} onClick={() => setMode("visual")}>
                Görsel
              </button>
              <button
                type="button"
                className={`px-3 py-1 ${mode === "html" ? "bg-ink text-cream" : "bg-white"}`}
                onClick={() => {
                  if (mode === "visual") syncFromVisual();
                  setMode("html");
                }}
              >
                HTML
              </button>
            </div>
            {mode === "visual" && (
              <>
                <button type="button" className={tool} title="Kalın" onClick={() => exec("bold")}><b>B</b></button>
                <button type="button" className={tool} title="İtalik" onClick={() => exec("italic")}><i>I</i></button>
                <button type="button" className={tool} title="Altı çizili" onClick={() => exec("underline")}><u>U</u></button>
                <button type="button" className={tool} onClick={() => exec("formatBlock", "<h2>")}>Başlık</button>
                <button type="button" className={tool} onClick={() => exec("formatBlock", "<p>")}>Paragraf</button>
                <button type="button" className={tool} onClick={() => exec("insertUnorderedList")}>• Liste</button>
                <button type="button" className={tool} onClick={() => exec("insertOrderedList")}>1. Liste</button>
                <button type="button" className={tool} onClick={() => exec("removeFormat")}>Biçimi temizle</button>
              </>
            )}
            <button type="button" className={tool} onClick={addLink}>Link</button>
            <button type="button" className={tool} onClick={addButton}>Buton</button>
            <select
              className={`${tool} min-w-0 max-w-full`}
              aria-label="Yer tutucu ekle"
              value=""
              onChange={(e) => {
                const k = e.target.value;
                if (k) insert(`{${k}}`);
              }}
            >
              <option value="">Yer tutucu ekle…</option>
              {p.placeholders.map((x) => (
                <option key={x.key} value={x.key}>{`{${x.key}}`} · {x.label}</option>
              ))}
            </select>
          </div>

          {mode === "visual" ? (
            <div
              ref={visual}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="E-posta metni"
              className="input min-h-[320px] overflow-auto bg-white font-[Arial,Helvetica,sans-serif] text-[15px] [&_a]:text-terra [&_a]:underline [&_h2]:text-xl [&_h2]:font-bold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
              onInput={syncFromVisual}
              onBlur={syncFromVisual}
              onFocus={() => (lastFocus.current = "body")}
            />
          ) : (
            <textarea
              ref={source}
              aria-label="HTML kodu"
              className="input min-h-[320px] font-mono text-xs leading-relaxed"
              spellCheck={false}
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              onFocus={() => (lastFocus.current = "body")}
            />
          )}

          {unknown.length > 0 && (
            <p className="text-sm text-amber-700">
              Bilinmeyen yer tutucu: {unknown.map((k) => `{${k}}`).join(", ")}. E-postada olduğu gibi görünür; yazımı kontrol edin.
            </p>
          )}
          <details className="text-xs text-zinc-600">
            <summary className="cursor-pointer">Yer tutucular</summary>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {p.placeholders.map((x) => (
                <li key={x.key}>
                  <code>{`{${x.key}}`}</code> {x.label}
                </li>
              ))}
            </ul>
            <p className="mt-2">Üstteki çerçeve ve alttaki Impressum / Datenschutz / Erstinformation satırı her e-postaya otomatik eklenir.</p>
          </details>
        </div>

        <div className="card min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Canlı önizleme</h2>
            <div className="inline-flex overflow-hidden rounded border border-ink/15 text-xs">
              <button type="button" className={`px-2 py-1 ${width === "desktop" ? "bg-ink text-cream" : "bg-white"}`} onClick={() => setWidth("desktop")}>Masaüstü</button>
              <button type="button" className={`px-2 py-1 ${width === "mobile" ? "bg-ink text-cream" : "bg-white"}`} onClick={() => setWidth("mobile")}>Mobil</button>
            </div>
          </div>
          {!p.noSubject && (
            <p className="text-sm">
              <span className="text-zinc-500">Konu:</span> <b data-testid="preview-subject">{previewSubject}</b>
            </p>
          )}
          <iframe
            title="E-posta önizlemesi"
            sandbox=""
            srcDoc={preview}
            className="mx-auto h-[560px] rounded-lg border border-ink/10 bg-white"
            style={{ width: width === "mobile" ? 375 : "100%" }}
          />
          <p className="text-xs text-zinc-500">Örnek kişi ve en yakın seminerin bilgileriyle doldurulmuştur.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" name="intent" value="save" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>
        <button className="btn-secondary" name="intent" value="test" disabled={pending} title="Ekrandaki metni kaydetmeden size gönderir">
          Bana test gönder
        </button>
        {p.customized && (
          <button className="btn-secondary" name="intent" value="reset" disabled={pending} onClick={restore}>
            {p.scope === "seminar" ? "Seminere özel şablonu kaldır" : "Yerleşik şablona dön"}
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={restore} title={`Ekrandaki metni ${p.fallbackLabel} ile değiştirir (kaydetmeden)`}>
          {p.fallbackLabel} metnini yükle
        </button>
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state.ok && <span className="text-sm text-green-700">{state.ok}</span>}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-zinc-600">Test gönderimi ayarları (spam testi)</summary>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            <span className="text-xs text-zinc-500">Alıcılar (boşsa siz; en fazla 5, virgülle)</span>
            <input name="testTo" className="input w-80" placeholder="ornek@hotmail.com, ornek@gmail.com" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-zinc-500">Gönderim servisi</span>
            <select name="testProvider" className="input" defaultValue="">
              <option value="">Varsayılan</option>
              <option value="brevo">Brevo</option>
              <option value="smtp2go">SMTP2GO</option>
              <option value="cloudflare">Cloudflare</option>
            </select>
          </label>
        </div>
        <p className="mt-1 text-xs text-zinc-500">Aynı e-postayı farklı servislerle gönderip hangisinin gelen kutusuna düştüğünü karşılaştırmak için. Konu satırında servis adı yazar.</p>
      </details>
    </form>
  );
}
