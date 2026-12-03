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
  where: string; // "In the Data sources table: " or ""
  el: HTMLElement;
  target: string; // the id the hash is set to
  snip: [string, string, string]; // before, the match, after
}

/** One searchable piece of prose: a paragraph, a list item, a definition, or a table row named by its table. */
interface Unit {
  section: string;
  target: string;
  where: string;
  text: string;
  el: HTMLElement;
}

const flat = (el: HTMLElement) => {
  const c = el.cloneNode(true) as HTMLElement;
  c.querySelectorAll("button, .api-out, .narrow, pre, svg").forEach((x) => x.remove());
  return (c.textContent ?? "").replace(/\s+/g, " ").trim();
};

function unitsOf(root: HTMLElement): Unit[] {
  const out: Unit[] = [];
  for (const s of root.querySelectorAll<HTMLElement>("[data-doc]")) {
    let target = s.id;
    let heading = s.querySelector("h2")?.textContent?.replace(/^Rule \d+\.\s*/, "").trim() ?? "";
    // walk the section in reading order; headings set where a hit jumps to and how a table is named
    for (const el of s.querySelectorAll<HTMLElement>("h3, p, li, dt, tr, .doc-verdicts > div")) {
      if (el.closest(".api-out, .narrow, pre")) continue;
      if (el.tagName === "H3") {
        if (el.id) target = el.id;
        heading = (el.textContent ?? "").trim();
        continue;
      }
      // a list item or paragraph inside something already indexed is skipped
      if (el.tagName === "P" && el.closest("li, dd, .doc-verdicts > div")) continue;
      if (el.tagName === "LI" && el.querySelector("li")) continue;
      let text = flat(el);
      let where = "";
      if (el.tagName === "DT") {
        const dd = el.nextElementSibling as HTMLElement | null;
        text = `${text}: ${dd ? flat(dd) : ""}`;
      }
      if (el.tagName === "TR") {
        if (el.closest("thead") || el.querySelector("th:only-child")) continue;
        const cells = [...el.querySelectorAll<HTMLElement>("td, th")].map(flat).filter(Boolean);
        text = cells.join(", ");
        const cap = el.closest("table")?.querySelector("caption")?.textContent?.trim();
        where = `In the ${cap || heading} table: `;
      }
      if (text.length > 1) out.push({ section: s.id, target, where, text, el });
    }
  }
  return out;
}

/** Three panes: sections and search on the left, the text, and what is on this page on the right. */
export function DocsShell({ sections, children }: { sections: DocSection[]; children: ReactNode }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const [sub, setSub] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState<Unit[]>([]);
  const [sel, setSel] = useState(0);
  const [menu, setMenu] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  // index the rendered prose once, so the search reads exactly what the page says (no code, no raw tables)
  useEffect(() => {
    if (body.current) setIndex(unitsOf(body.current));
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

  const { hits, total } = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return { hits: [] as Hit[], total: 0 };
    const words = t.split(/\s+/);
    const out: (Hit & { score: number })[] = [];
    for (const u of index) {
      const meta = sections.find((x) => x.id === u.section);
      const low = u.text.toLowerCase();
      if (!words.every((w) => low.includes(w))) continue;
      const at = low.indexOf(words[0]);
      const end = at + words[0].length;
      // start and end the snippet on word boundaries
      let from = Math.max(0, at - 48);
      if (from > 0) from = u.text.indexOf(" ", from) + 1 || from;
      let to = Math.min(u.text.length, end + 90);
      if (to < u.text.length) to = u.text.lastIndexOf(" ", to) > end ? u.text.lastIndexOf(" ", to) : to;
      const snip: Hit["snip"] = [(from ? "… " : "") + u.text.slice(from, at), u.text.slice(at, end), u.text.slice(end, to) + (to < u.text.length ? " …" : "")];
      const score = (meta?.title.toLowerCase().includes(t) ? 10 : 0) + words.reduce((n, w) => n + low.split(w).length - 1, 0) + (u.where ? 0 : 0.5);
      out.push({ id: `${u.section}-${out.length}`, title: meta?.title ?? u.section, label: meta?.label, where: u.where, el: u.el, target: u.target, snip, score });
    }
    out.sort((a, b) => b.score - a.score);
    return { hits: out.slice(0, 8), total: out.length };
  }, [q, index, sections]);

  useEffect(() => setSel(0), [q]);

  const go = (h: Hit) => {
    setQ("");
    setMenu(false);
    history.replaceState(null, "", `#${h.target}`);
    // a result inside a folded table (phones) opens its fold first
    for (let d = h.el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) (d as HTMLDetailsElement).open = true;
    h.el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    h.el.classList.add("doc-found");
    setTimeout(() => h.el.classList.remove("doc-found"), 2200);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!hits.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((i) => (i + 1) % hits.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(hits[Math.min(sel, hits.length - 1)]);
    }
  };

  const groups = Array.from(new Set(sections.map((s) => s.group)));
  const cur = sections.find((s) => s.id === active);

  return (
    <div className="docs">
      <aside className={`docs-nav${menu ? " open" : ""}`} aria-label="Docs sections">
        <div className="dn-search">
          <label htmlFor="dq" className="sr-only">
            Search the docs
          </label>
          <input
            ref={search}
            id="dq"
            type="search"
            className="field"
            placeholder="Search the docs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            autoComplete="off"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="dq-hits"
            aria-activedescendant={hits.length ? `dq-${sel}` : undefined}
          />
          <kbd aria-hidden="true">/</kbd>
        </div>
        {q.trim().length >= 2 && (
          <div className="dn-hits">
            <p className="dn-count small soft" role="status" aria-live="polite">
              {total ? `${total} result${total === 1 ? "" : "s"}${total > hits.length ? `, the best ${hits.length} shown` : ""}. Arrow keys to choose, Enter to jump.` : ""}
            </p>
            {hits.length ? (
              <ol id="dq-hits" role="listbox" aria-label="Results">
                {hits.map((h, i) => (
                  <li key={h.id} id={`dq-${i}`} role="option" aria-selected={i === sel}>
                    <a
                      href={`#${h.target}`}
                      className={i === sel ? "is-sel" : undefined}
                      onMouseEnter={() => setSel(i)}
                      onClick={(e) => {
                        e.preventDefault();
                        go(h);
                      }}
                    >
                      <b>{h.label ? `${h.label}. ${h.title}` : h.title}</b>
                      <span>
                        {h.where}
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
