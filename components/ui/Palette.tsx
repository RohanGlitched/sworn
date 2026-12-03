"use client";
// The ⌘K command palette: every filing on the register, every page, and a few actions.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Verdict } from "@/lib/core/types";
import { I, type IconName } from "./Icons";
import { Pie, V } from "./verdict";

export interface PaletteItem {
  slug: string;
  issuer: string;
  ticker: string;
  mint: string;
  claims: number;
  findings: number;
  strip?: Verdict[];
  note: string;
}

const PAGES: { href: string; label: string; hint: string; icon: IconName; keys?: string }[] = [
  { href: "/register", label: "Register", hint: "Every filing, with its rulings", icon: "list" },
  { href: "/notices", label: "Notices", hint: "Explanations requested, and withdrawals", icon: "bell" },
  { href: "/agent", label: "Agent console", hint: "Heartbeat, runs and every call", icon: "log" },
  { href: "/demo", label: "Live demo", hint: "Stage a breach on devnet", icon: "play" },
  { href: "/docs", label: "Docs", hint: "Rules, verifiers, data sources, API", icon: "book" },
  { href: "/docs#api", label: "API reference", hint: "Plain JSON, no key", icon: "code" },
  { href: "/docs#verify", label: "Verify a seal", hint: "Recompute the Merkle root yourself", icon: "seal" },
  { href: "/pricing", label: "Pricing", hint: "The register is free", icon: "coins" },
  { href: "/about", label: "About", hint: "Who runs Sworn, independence, corrections", icon: "shield" },
];

type Row =
  | { kind: "filing"; f: PaletteItem; counts: Partial<Record<Verdict, number>> }
  | { kind: "page"; href: string; label: string; hint: string; icon: IconName }
  | { kind: "action"; id: "theme"; label: string; hint: string; icon: IconName };

export function Palette({ items }: { items: PaletteItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const back = useRef<HTMLElement | null>(null);

  const show = useCallback(() => {
    back.current = document.activeElement as HTMLElement | null;
    setQ("");
    setSel(0);
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
    back.current?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) hide();
        else show();
      }
    };
    const onOpen = () => show();
    window.addEventListener("keydown", onKey);
    window.addEventListener("sworn:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("sworn:palette", onOpen);
    };
  }, [open, show, hide]);

  useEffect(() => {
    if (open) requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  const rows = useMemo<Row[]>(() => {
    const s = q.trim().toLowerCase();
    const filings = items
      .map((f) => {
        const counts: Partial<Record<Verdict, number>> = {};
        for (const v of f.strip ?? []) counts[v] = (counts[v] ?? 0) + 1;
        return { kind: "filing" as const, f, counts };
      })
      .filter(({ f, counts }) => {
        if (!s) return true;
        const words = Object.keys(counts).map((k) => V[k as Verdict].n);
        return `${f.issuer} ${f.ticker} ${f.mint} ${f.slug} ${words.join(" ")} ${f.note}`.toLowerCase().includes(s);
      })
      .slice(0, s ? 12 : 6);
    const pages = PAGES.filter((p) => !s || `${p.label} ${p.hint}`.toLowerCase().includes(s)).map((p) => ({ kind: "page" as const, ...p }));
    const actions: Row[] = !s || "theme dark light toggle appearance".includes(s) ? [{ kind: "action", id: "theme", label: "Switch theme", hint: "Dark or light", icon: "moon" }] : [];
    return [...filings, ...pages, ...actions];
  }, [q, items]);

  useEffect(() => {
    setSel((i) => Math.min(i, Math.max(0, rows.length - 1)));
  }, [rows.length]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  function go(r: Row | undefined) {
    if (!r) return;
    if (r.kind === "action") {
      const d = document.documentElement;
      const next = d.getAttribute("data-theme") === "light" ? "dark" : "light";
      d.setAttribute("data-theme", next);
      try {
        localStorage.setItem("sworn-theme", next);
      } catch {}
      setOpen(false);
      return;
    }
    setOpen(false);
    router.push(r.kind === "filing" ? `/filings/${r.f.slug}` : r.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault();
      setSel((i) => (rows.length ? (i + 1) % rows.length : 0));
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault();
      setSel((i) => (rows.length ? (i - 1 + rows.length) % rows.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(rows[sel]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      hide();
    } else if (e.key === "Tab") {
      // keep focus in the dialog
      e.preventDefault();
    }
  }

  if (!open) return null;
  const firstPage = rows.findIndex((r) => r.kind !== "filing");
  const nFilings = rows.filter((r) => r.kind === "filing").length;
  return (
    <div className="pal" onMouseDown={(e) => e.target === e.currentTarget && hide()}>
      <div className="pal-box" role="dialog" aria-modal="true" aria-label="Search filings and pages" onKeyDown={onKeyDown}>
        <div className="pal-in">
          <I name="search" />
          <input
            ref={input}
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            placeholder="Search filings, tickers, verdicts or pages"
            aria-label="Search filings and pages"
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            aria-activedescendant={rows[sel] ? `pal-${sel}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="pal-list" id="pal-list" role="listbox" ref={list} aria-label="Results">
          {nFilings ? (
            <li className="pal-h" role="presentation">
              Filings
            </li>
          ) : null}
          {rows.map((r, i) => (
            <FragmentRow key={r.kind === "filing" ? r.f.slug : r.kind === "page" ? r.href : r.id} r={r} i={i} sel={sel} heading={i === firstPage && firstPage >= 0} onPick={() => go(r)} onHover={() => setSel(i)} />
          ))}
          {!rows.length ? (
            <li className="pal-empty" role="presentation">
              Nothing matches &ldquo;{q}&rdquo;. Try a ticker such as STREAM, or a verdict such as Changed.
            </li>
          ) : null}
        </ul>
        <div className="pal-foot">
          <span>{items.length} filings on the register</span>
          <span className="keys">
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open
          </span>
        </div>
      </div>
    </div>
  );
}

function FragmentRow({ r, i, sel, heading, onPick, onHover }: { r: Row; i: number; sel: number; heading: boolean; onPick: () => void; onHover: () => void }) {
  return (
    <>
      {heading ? (
        <li className="pal-h" role="presentation">
          Go to
        </li>
      ) : null}
      <li id={`pal-${i}`} data-i={i} role="option" aria-selected={i === sel} className="pal-row" onClick={onPick} onMouseMove={onHover}>
        {r.kind === "filing" ? (
          <>
            <Pie counts={r.counts} />
            <span>{r.f.issuer}</span>
            <small>{r.f.ticker}</small>
            <em>{r.f.note}</em>
          </>
        ) : (
          <>
            <I name={r.icon} />
            <span>{r.label}</span>
            <small>{r.hint}</small>
            <em />
          </>
        )}
      </li>
    </>
  );
}
