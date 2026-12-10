import { startTransition, type FormEvent } from "react";

/**
 * React 19 resets an uncontrolled <form action={...}> after every submit, so a validation
 * error from the server (duplicate slug, invalid URL, ...) would wipe everything the admin typed.
 * Submitting through onSubmit + startTransition keeps the values; `action` stays on the form
 * as the no-JS fallback.
 */
export function keepValuesOnSubmit(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(fd));
  };
}
