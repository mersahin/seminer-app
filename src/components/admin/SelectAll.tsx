"use client";

/** Toggles every checkbox that belongs to the given form (via the form="" attribute). */
export function SelectAll({ form, name = "ids" }: { form: string; name?: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Tümünü seç"
      title="Tümünü seç"
      onChange={(e) => {
        document
          .querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"][name="${name}"]`)
          .forEach((cb) => (cb.checked = e.target.checked));
      }}
    />
  );
}
