"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { Strip } from "./Strip";
import { Stamp } from "./Stamp";
import type { Verdict } from "@/lib/core/types";

export interface PaletteItem {
  slug: string;
  issuer: string;
  ticker: string;
  mint: string;
  claims: number;
  findings: number;
  note: string;
  strip: Verdict[];
}

const WORST: Verdict[] = ["differs", "breached", "doesnt_add_up", "under_review", "changed", "holds", "cant_check"];
const worstOf = (s: Verdict[]) => WORST.find((v) => s.includes(v)) ?? null;

const PAGES = [
  { href: "/register", label: "The register", hint: "Every filing, searchable" },
  { href: "/notices", label: "Notices", hint: "Claims that need an explanation" },
  { href: "/agent", label: "The bench and the agent log", hint: "Watch a filing get checked" },
  { href: "/docs", label: "Docs", hint: "Rules, verifiers, data sources and the API" },
  { href: "/pricing", label: "Pricing", hint: "Free register, paid tools" },
  { href: "/demo", label: "Demonstration filing", hint: "A staged breach on devnet" },
];

type Row = { kind: "filing"; f: PaletteItem } | { kind: "page"; href: string; label: string; hint: string };

/** Put a filing on the bench: the instrument on this page takes it, or /agent opens with it. */
export function benchFiling(slug: string, push: (href: string) => void) {
  const w = window as unknown as { __swornBench?: boolean };
  if (w.__swornBench) {
    window.dispatchEvent(new CustomEvent("sworn:bench", { detail: slug }));
    document.getElementById("bench")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  } else push(`/agent?f=${encodeURIComponent(slug)}#bench`);
}

export function Palette({ items, open, onClose }: { items: PaletteItem[]; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const back = useRef<HTMLElement | null>(null);

  const rows: Row[] = useMemo(() => {
    const t = q.trim().toLowerCase();
    const fs = items.filter((f) => !t || f.issuer.toLowerCase().includes(t) || f.ticker.toLowerCase().includes(t) || f.mint.toLowerCase().startsWith(t) || f.slug.includes(t));
    const ps = PAGES.filter((p) => !t || p.label.toLowerCase().includes(t) || p.hint.toLowerCase().includes(t));
    return [...fs.map((f) => ({ kind: "filing", f }) as Row), ...ps.map((p) => ({ kind: "page", ...p }) as Row)];
  }, [q, items]);

  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement;
    setQ("");
    setSel(0);
    const t = setTimeout(() => input.current?.focus(), 10);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = o;
      back.current?.focus?.();
    };
  }, [open]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;
  const go = (r: Row, bench = false) => {
    onClose();
    if (r.kind === "page") router.push(r.href);
    else if (bench) benchFiling(r.f.slug, router.push);
    else router.push(`/filings/${r.f.slug}`);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(rows.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter" && rows[sel]) {
      e.preventDefault();
      go(rows[sel], e.shiftKey);
    } else if (e.key === "Tab") {
      // keep focus inside the dialog
      const f = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("input, button"));
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        f[f.length - 1]?.focus();
      } else if (!e.shiftKey && i === f.length - 1) {
        e.preventDefault();
        f[0]?.focus();
      }
    }
  };
  const nFilings = rows.filter((r) => r.kind === "filing").length;
  return (
    <div className="pal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Check a token" onKeyDown={onKey}>
        <div className="pal-in">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M11.6 11.6L16 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Token name, ticker or mint address"
            aria-label="Search the register by token name, ticker or mint address"
            aria-controls="pal-list"
            aria-activedescendant={rows[sel] ? `pal-${sel}` : undefined}
          />
          <button type="button" className="pal-esc" onClick={onClose}>
            Esc
          </button>
        </div>
        <ul className="pal-list" id="pal-list" role="listbox" ref={listRef}>
          {nFilings > 0 && <li className="pal-group" role="presentation">Filings on the register</li>}
          {rows.map((r, i) =>
            r.kind === "filing" ? (
              <li key={r.f.slug} id={`pal-${i}`} data-i={i} role="option" aria-selected={i === sel} className={`pal-row${i === sel ? " sel" : ""}`} onMouseEnter={() => setSel(i)}>
                <button type="button" className="pal-main" onClick={() => go(r)}>
                  <span className="pal-name">
                    {r.f.issuer} <span className="faint">{r.f.ticker}</span>
                  </span>
                  <span className="pal-strip" aria-hidden="true">
                    {worstOf(r.f.strip) ? <Stamp verdict={worstOf(r.f.strip)!} id={r.f.slug} small /> : null}
                    <Strip marks={r.f.strip} />
                  </span>
                  <span className={`pal-note${r.f.findings ? " hot" : ""}`}>
                    {r.f.claims} claims, {r.f.note}
                  </span>
                </button>
                <button type="button" className="pal-bench" onClick={() => go(r, true)} aria-label={`Put ${r.f.issuer} on the bench`}>
                  Put on the bench
                </button>
              </li>
            ) : (
              <li key={r.href} id={`pal-${i}`} data-i={i} role="option" aria-selected={i === sel} className={`pal-row page${i === sel ? " sel" : ""}`} onMouseEnter={() => setSel(i)}>
                {i === nFilings && <span className="pal-group">Pages</span>}
                <button type="button" className="pal-main" onClick={() => go(r)}>
                  <span className="pal-name">{r.label}</span>
                  <span className="pal-note">{r.hint}</span>
                </button>
              </li>
            ),
          )}
          {rows.length === 0 && (
            <li className="pal-empty">
              <span className="stamp small v-cant_check" style={{ ["--rot" as any]: "-2deg" }}>
                Not on file
              </span>
              <span>
                No filing on the register matches &ldquo;{q}&rdquo;. Sworn rules Solana filings from the Blockworks Token Transparency register; a token without a filing has nothing to check yet. Try a ticker, such as {items[0]?.ticker ?? "JTO"}, or <a href="/register">browse the register</a>.
              </span>
            </li>
          )}
        </ul>
        <div className="pal-foot tiny" hidden={rows.length === 0}>
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open the ruling, <kbd>Shift</kbd> + <kbd>Enter</kbd> to put it on the bench
          </span>
        </div>
      </div>
    </div>
  );
}
