"use client";

import { useState } from "react";

export function CopyButton({ value, label = "Kopyala", done = "Kopyalandı", className = "btn-secondary" }: { value: string; label?: string; done?: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`${className} shrink-0`}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
    >
      {ok ? done : label}
    </button>
  );
}
