"use client";
import { useState } from "react";
import { I } from "./Icons";

/** Copies text to the clipboard and says so for two seconds. */
export function Copy({ text, label = "Copy", className = "btn-xs copy" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      data-done={done}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {}
      }}
      aria-label={done ? "Copied" : `${label}: ${text.length > 60 ? text.slice(0, 57) + "…" : text}`}
    >
      <I name={done ? "check" : "copy"} />
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </button>
  );
}
