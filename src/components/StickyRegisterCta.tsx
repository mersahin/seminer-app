"use client";

import { useEffect, useState } from "react";

/**
 * Phones only: a register button pinned to the bottom of the screen until the visitor reaches the form.
 * On a phone the form sits ~2.5 screens below the title; this keeps the call to action in reach.
 * Hidden once the form's top edge is on screen (or scrolled past), and on lg+ where the form is beside the text.
 */
export function StickyRegisterCta({ targetId, label }: { targetId: string; label: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    const update = () => setShow(target.getBoundingClientRect().top > window.innerHeight - 40);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [targetId]);

  const go = () => {
    const target = document.getElementById(targetId);
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    target.querySelector<HTMLInputElement>("input:not([type=hidden]):not([tabindex='-1'])")?.focus({ preventScroll: true });
  };

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 px-4 pt-3 transition-transform duration-300 lg:hidden ${show ? "translate-y-0" : "pointer-events-none translate-y-full"}`}
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      aria-hidden={!show}
    >
      <button type="button" onClick={go} tabIndex={show ? 0 : -1} className="btn w-full text-base" data-testid="sticky-register">
        {label} ↓
      </button>
    </div>
  );
}
