"use client";
// The notices as an inbox: filters, rows grouped by where each notice stands, and j/k/Enter to move and open.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { I } from "@/components/ui/Icons";
import { Tile } from "@/components/ui/verdict";

export interface InboxRow {
  id: string;
  formerId?: string;
  issuer: string;
  ticker: string;
  section: string;
  kind: string | null;
  group: "review" | "open" | "closed" | "demo";
  closedWord?: "Withdrawn" | "Cured";
  line: string;
  at: string;
  rule: string;
  /** other notices on the same filing, folded into this row while they are all under review */
  more?: InboxRow[];
}

type Key = "all" | "review" | "open" | "answered" | "closed" | "demo";
const KEYS: { k: Key; label: string; c?: string }[] = [
  { k: "all", label: "All" },
  { k: "review", label: "Under review", c: "var(--v-review)" },
  { k: "open", label: "Open", c: "var(--v-differs)" },
  { k: "answered", label: "Answered", c: "var(--v-holds)" },
  { k: "closed", label: "Withdrawn", c: "var(--v-cant)" },
  { k: "demo", label: "Demonstration", c: "var(--v-breached)" },
];
const GROUPS: { g: InboxRow["group"]; h: string; note: string }[] = [
  { g: "review", h: "Under review", note: "Published after a hand check and 48 hours' notice to the issuer" },
  { g: "open", h: "Open", note: "An explanation is requested" },
  { g: "closed", h: "Withdrawn", note: "Kept on the register with the reason" },
  { g: "demo", h: "Demonstration on devnet", note: "Sworn's own token, staged and cured" },
];
// old links (?kind=…) still open filtered
const OLD: Record<string, Key> = { under_review: "review", withdrawn: "closed", demo: "demo", differs: "open", breached: "open", doesnt_add_up: "open", changed: "open" };
const KIND_C: Record<string, string> = { differs: "var(--v-differs)", breached: "var(--v-breached)", doesnt_add_up: "var(--v-dau)", changed: "var(--v-changed)" };
const KIND_W: Record<string, string> = { differs: "Differs", breached: "Breached", doesnt_add_up: "Doesn't add up", changed: "Changed since filing" };

function dotFor(r: InboxRow) {
  if (r.group === "review") return "var(--v-review)";
  if (r.group === "closed") return "var(--v-cant)";
  if (r.closedWord === "Cured") return "var(--v-holds)";
  return KIND_C[r.kind ?? ""] ?? "var(--v-cant)";
}
function stateWord(r: InboxRow) {
  if (r.group === "review") return "Under review";
  if (r.closedWord) return r.closedWord;
  return KIND_W[r.kind ?? ""] ?? "Open";
}

export function NoticeInbox({ rows, replyNote }: { rows: InboxRow[]; replyNote: string }) {
  const router = useRouter();
  const [on, setOn] = useState<Key>("all");
  const [allDemo, setAllDemo] = useState(false);
  const [cur, setCur] = useState(-1);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("kind");
    const key = k ? ((KEYS.some((x) => x.k === k) ? k : OLD[k]) as Key | undefined) : undefined;
    if (key) setOn(key);
  }, []);
  const pick = (k: Key) => {
    setOn(k);
    setCur(-1);
    const u = new URL(window.location.href);
    if (k !== "all") u.searchParams.set("kind", k);
    else u.searchParams.delete("kind");
    window.history.replaceState(null, "", u.toString());
  };

  const count = (k: Key) => (k === "all" ? rows.length : k === "answered" ? 0 : rows.filter((r) => r.group === k).length);
  const groups = useMemo(() => {
    const keep = on === "all" ? rows : on === "answered" ? [] : rows.filter((r) => r.group === on);
    return GROUPS.map((g) => {
      let items = keep.filter((r) => r.group === g.g);
      if (g.g === "review") {
        // one row per filing: four rows with the same sentence say nothing the heading doesn't
        const by = new Map<string, InboxRow>();
        for (const r of items) {
          const k = by.get(r.issuer);
          if (k) (k.more ??= []).push(r);
          else by.set(r.issuer, { ...r });
        }
        items = [...by.values()].map((r) => (r.more?.length ? { ...r, line: `${r.more.length + 1} notices on this filing` } : { ...r, line: "Details withheld until the hand check" }));
      }
      const cap = g.g === "demo" && on !== "demo" && !allDemo ? 3 : Infinity;
      return { ...g, items: items.slice(0, cap), hidden: Math.max(0, items.length - cap) };
    }).filter((g) => g.items.length);
  }, [rows, on, allDemo]);
  const flat = groups.flatMap((g) => g.items);

  // j/k or arrows move, Enter opens; only while focus is in the list or on the page body
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable], .pal") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!(t === document.body || list.current?.contains(t))) return;
      if (e.key === "j" || e.key === "ArrowDown" || e.key === "k" || e.key === "ArrowUp") {
        if (!flat.length) return;
        e.preventDefault();
        const d = e.key === "j" || e.key === "ArrowDown" ? 1 : -1;
        const n = Math.max(0, Math.min(flat.length - 1, cur + d));
        setCur(n);
        list.current?.querySelector<HTMLAnchorElement>(`[data-i="${n}"]`)?.focus();
      } else if (e.key === "Enter" && cur >= 0 && t === document.body) {
        router.push(`/notices/${flat[cur].id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flat, cur, router]);

  let i = -1;
  return (
    <div className="nt-inbox">
      <div className="nt-tools">
        <div className="pg-filters" role="group" aria-label="Show notices">
          {KEYS.map((x) => (
            <button key={x.k} type="button" aria-pressed={on === x.k} onClick={() => pick(x.k)}>
              {x.c ? <i className="d" style={{ "--c": x.c } as CSSProperties} aria-hidden="true" /> : null}
              {x.label} <em>{count(x.k)}</em>
            </button>
          ))}
        </div>
        <p className="nt-keys" aria-hidden="true">
          <kbd>j</kbd>
          <kbd>k</kbd> to move, <kbd>Enter</kbd> to open
        </p>
      </div>

      <div className="panel nt-list" ref={list} role="region" aria-label="Notices" aria-live="polite">
        {groups.length === 0 ? (
          <div className="empty">
            <b>{on === "answered" ? "No issuer has replied yet" : "No notice of this kind"}</b>
            {on === "answered" ? replyNote : "Pick another filter to see the rest."}
          </div>
        ) : null}
        {groups.map((g) => (
          <section key={g.g} className="nt-group" aria-label={g.h}>
            <h2 className="nt-gh">
              <span>{g.h}</span>
              <em>{rows.filter((r) => r.group === g.g).length}</em>
              <small>{g.note}</small>
            </h2>
            <ul>
              {g.items.map((r) => {
                const idx = ++i;
                return (
                  <li key={r.id}>
                    <Link href={`/notices/${r.id}`} className={`nt-row${cur === idx ? " cur" : ""}`} data-i={idx} onFocus={() => setCur(idx)}>
                      <i className="d" style={{ "--c": dotFor(r) } as CSSProperties} aria-hidden="true" />
                      <span className="nt-id mono">{r.id}</span>
                      <Tile ticker={r.ticker} />
                      <span className="nt-main">
                        <b>
                          {r.issuer}
                          {r.section ? <span> §{r.section}</span> : null}
                          {r.formerId ? <span className="nt-former"> filed as {r.formerId}</span> : null}
                        </b>
                        <span className="nt-line">{r.line}</span>
                      </span>
                      <span className="nt-state">{stateWord(r)}</span>
                      <time className="nt-at" dateTime={r.at}>
                        {new Date(r.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}
                      </time>
                    </Link>
                    {r.more?.length ? (
                      <p className="nt-also">
                        Also under review:{" "}
                        {r.more.map((m, j) => (
                          <span key={m.id}>
                            {j ? ", " : ""}
                            <Link className="ln mono" href={`/notices/${m.id}`}>
                              {m.id}
                            </Link>
                          </span>
                        ))}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {g.hidden ? (
              <button type="button" className="nt-more" onClick={() => setAllDemo(true)}>
                <I name="chev" />
                Show {g.hidden} earlier demonstration run{g.hidden === 1 ? "" : "s"}
              </button>
            ) : null}
          </section>
        ))}
      </div>
    </div>
  );
}
