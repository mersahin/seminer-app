"use client";

import Link from "next/link";
import { useActionState, useRef } from "react";
import { keepValuesOnSubmit } from "@/components/admin/keepValues";
import { DraftBanner, useFormDraft } from "./formDraft";
import { registerAction, type RegisterState } from "@/app/actions/register";
import type { FormField } from "@/db/schema";
import type { Dict } from "@/lib/i18n";
import { useTimeZone } from "@/lib/useTimeZone";
import { Turnstile } from "./Turnstile";

type Props = {
  seminarSlug: string;
  refCode?: string;
  /** Invite code of the registrant whose link was opened (/d/{code}). */
  inviteCode?: string;
  /** Traffic source of this visit (lib/channel.ts), stored with the registration. */
  channel?: string;
  quick: boolean;
  askPhone: boolean;
  phoneRequired: boolean;
  fields: FormField[];
  d: Dict;
  turnstileSiteKey?: string;
  lang?: string;
};

export function RegistrationForm({ seminarSlug, refCode, inviteCode, channel, quick, askPhone, phoneRequired, fields, d, turnstileSiteKey, lang = "tr" }: Props) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerAction, { status: "idle" });
  const tz = useTimeZone();
  const v = state.values ?? {};
  const err = state.fieldErrors ?? {};
  const ref = useRef<HTMLFormElement>(null);
  // Never lose what the visitor typed: values survive server errors, crashes and reloads (this tab only).
  const { restored, discard } = useFormDraft(ref, `reg:${seminarSlug}`, "session");

  if (state.status === "duplicate") {
    return (
      <div className="card text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sage/15 text-2xl text-sage">✓</div>
        <h2 className="font-display mb-2 text-2xl">{d.alreadyTitle}</h2>
        <p className="text-zinc-700">{state.message}</p>
      </div>
    );
  }

  return (
    <form ref={ref} action={action} onSubmit={keepValuesOnSubmit(action)} className="card space-y-4 p-7 sm:p-8" noValidate>
      <DraftBanner show={!!restored} onDiscard={discard} lang={lang === "de" ? "de" : "tr"} />
      {!quick && (
        <div className="mb-2">
          <h2 className="font-display text-2xl">{d.register}</h2>
          <p className="text-sm text-ink-soft">{d.formSubtitle}</p>
        </div>
      )}
      <input type="hidden" name="_seminar" value={seminarSlug} />
      <input type="hidden" name="_ref" value={refCode ?? ""} />
      <input type="hidden" name="_inv" value={inviteCode ?? ""} />
      <input type="hidden" name="_ch" value={channel ?? ""} />
      <input type="hidden" name="_mode" value={quick ? "quick" : "full"} />
      <input type="hidden" name="_tz" value={tz} />
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label>
          Website <input type="text" name="_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {quick && (
        <div>
          <h2 className="text-xl font-bold">{d.quickTitle}</h2>
          <p className="text-zinc-600">{d.quickText}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="firstName">{d.firstName} *</label>
          <input className="input" id="firstName" name="firstName" autoComplete="given-name" required defaultValue={v.firstName} />
          <Err msg={err["firstName"]} />
        </div>
        <div>
          <label className="label" htmlFor="lastName">{d.lastName} *</label>
          <input className="input" id="lastName" name="lastName" autoComplete="family-name" required defaultValue={v.lastName} />
          <Err msg={err["lastName"]} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="email">{d.email} *</label>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required defaultValue={v.email} />
        <Err msg={err["email"]} />
      </div>

      {!quick && askPhone && (
        <div>
          <label className="label" htmlFor="phone">{d.phone}{phoneRequired ? " *" : ""}</label>
          <input className="input" id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={v.phone} />
          <Err msg={err["phone"]} />
        </div>
      )}

      {!quick &&
        fields.map((f) => {
          const name = `f_${f.key}`;
          const label = `${f.label}${f.required ? " *" : ""}`;
          if (f.type === "checkbox")
            return (
              <div key={f.key}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name={name} defaultChecked={v[name] === "on"} className="mt-1" />
                  <span>{label}</span>
                </label>
                <Err msg={err[name]} />
              </div>
            );
          return (
            <div key={f.key}>
              <label className="label" htmlFor={name}>{label}</label>
              {f.type === "textarea" ? (
                <textarea className="input" id={name} name={name} rows={3} defaultValue={v[name]} />
              ) : f.type === "select" ? (
                <select className="input" id={name} name={name} defaultValue={v[name] ?? ""}>
                  <option value="">—</option>
                  {(f.options ?? []).map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input className="input" id={name} name={name} type={f.type} defaultValue={v[name]} />
              )}
              <Err msg={err[name]} />
            </div>
          );
        })}

      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consent" required className="mt-1" defaultChecked={v.consent === "on"} />
          <span>
            {d.privacyConsent}
            <Link href="/datenschutz" target="_blank" className="text-terra underline">{d.privacyLink}</Link> *
          </span>
        </label>
        <Err msg={err["consent"]} />
        <p className="text-xs text-zinc-500">
          {d.erstInfoForm}{" "}
          <Link href="/erstinformation" target="_blank" className="underline">{d.erstInfoLink}</Link>
        </p>
        {!quick && (
          // One optional opt-in (DMN 10 Dec: fewer checkboxes). The required privacy consent stays separate.
          <label className="flex items-start gap-2 text-zinc-600">
            <input type="checkbox" name="updates" className="mt-1" defaultChecked={v.updates === "on"} />
            <span>{askPhone ? d.updatesConsent : d.marketingConsent}</span>
          </label>
        )}
      </div>

      {state.status === "error" && state.message && <p className="text-sm text-red-600">{state.message}</p>}

      {turnstileSiteKey && <Turnstile siteKey={turnstileSiteKey} lang={lang} resetKey={state} />}
      <button className="btn w-full py-4 text-lg" disabled={pending}>
        {pending ? d.submitting : quick ? d.quickSubmit : d.submit}
      </button>
    </form>
  );
}

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-sm text-red-600">{msg}</p> : null;
}
