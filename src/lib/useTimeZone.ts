"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** Browser IANA time zone; empty string during SSR. */
export function useTimeZone(): string {
  return useSyncExternalStore(
    noop,
    () => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return "";
      }
    },
    () => "",
  );
}
