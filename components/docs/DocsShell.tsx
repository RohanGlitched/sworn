"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export interface DocSection {
  id: string;
  title: string;
  label?: string; // "Rule 3"
  group: string;
  subs: { id: string; title: string }[];
}

interface Hit {
  id: string;
  title: string;
  label?: string;
  snip: [string, string, string]; // before, the match, after
}

/** Three panes: sections and search on the left, the text, and what is on this page on the right. */
export function DocsShell({ sections, children }: { sections: DocSection[]; children: ReactNode }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const [sub, setSub] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState<{ id: string; text: string }[]>([]);
  const [menu, setMenu] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  // index the rendered text once, so the search reads exactly what the page says
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    setIndex(
      [...el.querySelectorAll<HTMLElement>("[data-doc]")].map((s) => {
        const c = s.cloneNode(true) as HTMLElement;
        // a space after anything laid out as its own box (blocks, grid and flex items, stamps),
        // so "Differs" and "The data shows" in two boxes never run together
        const live = [...s.querySelectorAll<HTMLElement>("*")];
        const copy = [...c.querySelectorAll<HTMLElement>("*")];
        live.forEach((x, i) => {
          const d = getComputedStyle(x).display;
          if (d !== "inline" && copy[i]) copy[i].append(" ");
          else if (x.parentElement && /flex|grid/.test(getComputedStyle(x.parentElement).display) && copy[i]) copy[i].append(" ");
        });
        c.querySelectorAll("button, .api-out, .narrow").forEach((x) => x.remove());
        return { id: s.id, text: (c.textContent ?? "").replace(/\s+/g, " ").trim() };
      }),
    );
  }, []);

  // which section and subsection are being read
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const secs = [...el.querySelectorAll<HTMLElement>("[data-doc]")];
    const heads = [...el.querySelectorAll<HTMLElement>("[data-doc] h3[id]")];
    let raf = 0;
    const run = () => {
      raf = 0;
      const y = window.innerHeight * 0.28;
      let cur = secs[0]?.id ?? "";
      for (const s of secs) if (s.getBoundingClientRect().top <= y) cur = s.id;
      let h: string | null = null;
      for (const x of heads) if (x.closest("[data-doc]")?.id === cur && x.getBoundingClientRect().top <= y) h = x.id;
      setActive(cur);
      setSub(h);
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    run();
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
    };
  }, []);

  // "/" focuses the search
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const hits: Hit[] = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const words = t.split(/\s+/);
    const out: (Hit & { score: number })[] = [];
    for (const s of index) {
      const meta = sections.find((x) => x.id === s.id);
      const low = s.text.toLowerCase();
      if (!words.every((w) => low.includes(w))) continue;
      const at = low.indexOf(words[0]);
      const end = at + words[0].length;
      // start and end the snippet on word boundaries
      let from = Math.max(0, at - 56);
      if (from > 0) from = s.text.indexOf(" ", from) + 1 || from;
      let to = Math.min(s.text.length, end + 100);
      if (to < s.text.length) to = s.text.lastIndexOf(" ", to) > end ? s.text.lastIndexOf(" ", to) : to;
      const snip: Hit["snip"] = [(from ? "… " : "") + s.text.slice(from, at), s.text.slice(at, end), s.text.slice(end, to) + (to < s.text.length ? " …" : "")];
      const score = (meta?.title.toLowerCase().includes(t) ? 10 : 0) + words.reduce((n, w) => n + low.split(w).length - 1, 0);
      out.push({ id: s.id, title: meta?.title ?? s.id, label: meta?.label, snip, score });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 8);
  }, [q, index, sections]);

  const groups = Array.from(new Set(sections.map((s) => s.group)));
  const cur = sections.find((s) => s.id === active);

  return (
    <div className="docs">
      <aside className={`docs-nav${menu ? " open" : ""}`} aria-label="Docs sections">
        <div className="dn-search">
          <label htmlFor="dq" className="sr-only">
            Search the docs
          </label>
          <input ref={search} id="dq" type="search" className="field" placeholder="Search the docs" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          <kbd aria-hidden="true">/</kbd>
        </div>
        {q.trim().length >= 2 && (
          <div className="dn-hits" role="status" aria-live="polite">
            {hits.length ? (
              <ol>
                {hits.map((h) => (
                  <li key={h.id}>
                    <a
                      href={`#${h.id}`}
                      onClick={() => {
                        setQ("");
                        setMenu(false);
                      }}
                    >
                      <b>{h.label ? `${h.label}. ${h.title}` : h.title}</b>
                      <span>
                        {h.snip[0]}
                        <mark>{h.snip[1]}</mark>
                        {h.snip[2]}
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="small soft">Nothing in the docs matches &ldquo;{q.trim()}&rdquo;. Try a rule code such as W-201, or a word such as seal.</p>
            )}
          </div>
        )}
        <button type="button" className="dn-toggle btn btn-sm" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          {menu ? "Hide the sections" : `Sections: ${cur ? (cur.label ? `${cur.label}. ${cur.title}` : cur.title) : ""}`}
        </button>
        <nav className="dn-list">
          {groups.map((g) => (
            <div key={g} className="dn-group">
              <p className="dn-g">{g}</p>
              <ol>
                {sections
                  .filter((s) => s.group === g)
                  .map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} aria-current={s.id === active ? "location" : undefined} onClick={() => setMenu(false)}>
                        {s.label ? <span className="dn-n">{s.label.replace(/^Rule /, "")}</span> : null}
                        {s.title}
                      </a>
                    </li>
                  ))}
              </ol>
            </div>
          ))}
        </nav>
      </aside>
      <div className="docs-body" ref={body}>
        {children}
      </div>
      <aside className="docs-otp" aria-label="On this page">
        {cur && (
          <>
            <p className="dn-g">On this page</p>
            <p className="otp-t">{cur.label ? `${cur.label}. ${cur.title}` : cur.title}</p>
            {cur.subs.length > 0 && (
              <ol>
                {cur.subs.map((x) => (
                  <li key={x.id}>
                    <a href={`#${x.id}`} aria-current={x.id === sub ? "location" : undefined}>
                      {x.title}
                    </a>
                  </li>
                ))}
              </ol>
            )}
            <a className="otp-top small" href="#top">
              Back to the top of the docs
            </a>
          </>
        )}
      </aside>
    </div>
  );
}
