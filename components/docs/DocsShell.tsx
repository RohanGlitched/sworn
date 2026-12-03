"use client";
// The docs frame: sections and search on the left, the text in the middle, "On this page" on the right.
// On phones the sections collapse into a bar under the site nav that opens a sheet.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKE, type ReactNode } from "react";
import { I, type IconName } from "@/components/ui/Icons";

export interface DocSection {
  id: string;
  title: string;
  label?: string; // "Rule 3"
  group: string;
  icon?: IconName;
  subs: { id: string; title: string }[];
}

interface Hit {
  key: string;
  title: string;
  label?: string;
  where: string;
  el: HTMLElement;
  target: string;
  snip: [string, string, string];
  /** how many identical rows were folded into this hit */
  n?: number;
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
  c.querySelectorAll("button, .dx-out, pre, svg, .dx-sr").forEach((x) => x.remove());
  // keep a space between elements that sit side by side (a code and its title), then tidy the punctuation
  c.querySelectorAll("*").forEach((x) => x.append(" "));
  return (c.textContent ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?)'’”])/g, "$1")
    .replace(/([(“])\s+/g, "$1")
    .trim();
};

function unitsOf(root: HTMLElement): Unit[] {
  const out: Unit[] = [];
  for (const s of root.querySelectorAll<HTMLElement>("[data-doc]")) {
    let target = s.id;
    let heading = s.querySelector("h2")?.textContent?.trim() ?? "";
    for (const el of s.querySelectorAll<HTMLElement>("h3, p, li, dt, tr, blockquote, summary")) {
      if (el.closest(".dx-out, pre")) continue;
      if (el.tagName === "H3") {
        if (el.id) target = el.id;
        heading = flat(el);
        continue;
      }
      if (el.tagName === "SUMMARY") {
        const d = el.parentElement;
        if (d?.id) target = d.id;
        // a verifier entry is found by its code, title and rule together
        const rule = d?.querySelector<HTMLElement>(":scope > .dx-vr");
        if (d?.id && rule) out.push({ section: s.id, target, where: "", text: `${flat(el)}: ${flat(rule)}`, el: d as HTMLElement });
        continue;
      }
      if (el.classList.contains("dx-vr")) continue;
      if (el.tagName === "P" && el.closest("li, dd")) continue;
      if (el.tagName === "LI" && (el.querySelector("li") || el.closest(".dx-quick"))) continue;
      let text = flat(el);
      let where = "";
      if (el.tagName === "DT") {
        const dd = el.nextElementSibling as HTMLElement | null;
        text = `${text}: ${dd ? flat(dd) : ""}`;
      }
      if (el.tagName === "TR") {
        if (el.closest("thead")) continue;
        text = [...el.querySelectorAll<HTMLElement>("td, th")].map(flat).filter(Boolean).join(", ");
        const cap = el.closest("table")?.querySelector("caption")?.textContent?.trim();
        where = `In the ${cap || heading} table: `;
      }
      if (text.length > 1) out.push({ section: s.id, target, where, text, el });
    }
  }
  return out;
}

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function DocsShell({ sections, children }: { sections: DocSection[]; children: ReactNode }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const [sub, setSub] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState<Unit[]>([]);
  const [sel, setSel] = useState(0);
  const [sheet, setSheet] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const navList = useRef<HTMLElement>(null);

  // index the rendered prose once, so the search reads exactly what the page says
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
      const y = window.innerHeight * 0.3;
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

  // keep the active item in view inside the scrolling sidebar
  useEffect(() => {
    const a = navList.current?.querySelector<HTMLElement>(`a[data-id="${active}"]`);
    const box = navList.current?.closest<HTMLElement>(".dx-side-in");
    if (!a || !box || window.innerWidth < 1000) return;
    const r = a.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.top < b.top + 80 || r.bottom > b.bottom - 24) box.scrollTo({ top: box.scrollTop + r.top - b.top - b.height / 3, behavior: reduced() ? "auto" : "smooth" });
  }, [active]);

  // "/" focuses the search; Escape closes the sheet or clears the search
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        if (window.innerWidth < 1000) setSheet(true);
        requestAnimationFrame(() => search.current?.focus());
      } else if (e.key === "Escape") {
        setSheet(false);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // the sheet locks the page behind it
  useEffect(() => {
    document.documentElement.classList.toggle("dx-lock", sheet);
    return () => document.documentElement.classList.remove("dx-lock");
  }, [sheet]);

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
      let from = Math.max(0, at - 44);
      if (from > 0) from = u.text.indexOf(" ", from) + 1 || from;
      let to = Math.min(u.text.length, end + 84);
      if (to < u.text.length) to = u.text.lastIndexOf(" ", to) > end ? u.text.lastIndexOf(" ", to) : to;
      const snip: Hit["snip"] = [(from ? "… " : "") + u.text.slice(from, at), u.text.slice(at, end), u.text.slice(end, to) + (to < u.text.length ? " …" : "")];
      const score = (u.target.toLowerCase() === t ? 20 : 0) + (meta?.title.toLowerCase().includes(t) ? 10 : 0) + words.reduce((n, w) => n + low.split(w).length - 1, 0) + (u.where ? 0 : 0.5);
      out.push({ key: `${u.section}-${out.length}`, title: meta?.title ?? u.section, label: meta?.label, where: u.where, el: u.el, target: u.target, snip, score });
    }
    out.sort((a, b) => b.score - a.score);
    // rows that read the same (a rule table that repeats one tolerance) are one result with a count
    const seen = new Map<string, Hit & { score: number }>();
    const uniq: (Hit & { score: number })[] = [];
    for (const h of out) {
      const k = `${h.title}|${h.where}|${h.snip.join("")}`;
      const first = seen.get(k);
      if (first) first.n = (first.n ?? 1) + 1;
      else {
        seen.set(k, h);
        uniq.push(h);
      }
    }
    return { hits: uniq.slice(0, 8), total: uniq.length };
  }, [q, index, sections]);

  useEffect(() => setSel(0), [q]);

  const go = (h: Hit) => {
    setQ("");
    setSheet(false);
    history.replaceState(null, "", `#${h.target}`);
    for (let d = h.el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) (d as HTMLDetailsElement).open = true;
    requestAnimationFrame(() => {
      h.el.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
      h.el.classList.add("dx-found");
      setTimeout(() => h.el.classList.remove("dx-found"), 2200);
    });
  };
  const onKey = (e: RKE<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (q) {
        e.stopPropagation();
        setQ("");
      }
      return;
    }
    if (!hits.length) return;
    if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault();
      setSel((i) => (i + 1) % hits.length);
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault();
      setSel((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(hits[Math.min(sel, hits.length - 1)]);
    }
  };

  const groups = Array.from(new Set(sections.map((s) => s.group)));
  const cur = sections.find((s) => s.id === active);
  const open = q.trim().length >= 2;

  return (
    <div className="dx">
      <div className="dx-bar">
        <button type="button" className="dx-bar-btn" aria-expanded={sheet} aria-controls="dx-side" onClick={() => setSheet(true)}>
          <I name="list" />
          <span className="dx-bar-t">
            {cur?.label ? <em>{cur.label}</em> : null}
            {cur?.title ?? "Sections"}
          </span>
          <I name="chev" className="dx-bar-chev" />
        </button>
        <button
          type="button"
          className="dx-bar-search"
          aria-label="Search the docs"
          onClick={() => {
            setSheet(true);
            requestAnimationFrame(() => search.current?.focus());
          }}
        >
          <I name="search" />
        </button>
      </div>

      {sheet ? <div className="dx-scrim" onClick={() => setSheet(false)} aria-hidden="true" /> : null}

      <aside id="dx-side" className={`dx-side${sheet ? " open" : ""}`} aria-label="Docs sections">
        <div className="dx-sheet-h">
          <b>Docs</b>
          <button type="button" className="icon-btn" aria-label="Close the sections" onClick={() => setSheet(false)}>
            <I name="x" />
          </button>
        </div>
        <div className={`dx-search${open ? " open" : ""}`}>
          <label htmlFor="dq" className="dx-sr">
            Search the docs
          </label>
          <I name="search" className="dx-si" />
          <input
            ref={search}
            id="dq"
            type="search"
            placeholder="Search the docs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={hits.length > 0}
            aria-controls="dq-hits"
            aria-activedescendant={hits.length ? `dq-${sel}` : undefined}
          />
          <kbd aria-hidden="true">/</kbd>
          {open ? (
            <div className="dx-hits">
              <p className="dx-hits-n" role="status" aria-live="polite">
                {total ? `${total} result${total === 1 ? "" : "s"}${total > hits.length ? `, best ${hits.length} shown` : ""}` : "No results"}
              </p>
              {hits.length ? (
                <ol id="dq-hits" role="listbox" aria-label="Results">
                  {hits.map((h, i) => (
                    <li key={h.key} id={`dq-${i}`} role="option" aria-selected={i === sel}>
                      <a
                        href={`#${h.target}`}
                        tabIndex={-1}
                        onMouseMove={() => setSel(i)}
                        onClick={(e) => {
                          e.preventDefault();
                          go(h);
                        }}
                      >
                        <b>
                          {h.label ? <em>{h.label}</em> : null}
                          {h.title}
                        </b>
                        <span>
                          {h.where}
                          {h.snip[0]}
                          <mark>{h.snip[1]}</mark>
                          {h.snip[2]}
                          {h.n ? <em className="dx-hit-n"> {h.n} matches</em> : null}
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="dx-hits-none">Nothing in the docs matches &ldquo;{q.trim()}&rdquo;. Try a rule code such as W-201, or a word such as seal.</p>
              )}
              {hits.length ? (
                <p className="dx-hits-k" aria-hidden="true">
                  <kbd>↑</kbd>
                  <kbd>↓</kbd> to choose <kbd>Enter</kbd> to jump <kbd>Esc</kbd> to clear
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="dx-side-in">
          <nav className="dx-nav" ref={navList} aria-label="Sections">
            {groups.map((g) => (
              <div key={g} className="dx-ng">
                <p className="dx-ngt">{g}</p>
                <ol>
                  {sections
                    .filter((s) => s.group === g)
                    .map((s) => {
                      const on = s.id === active;
                      return (
                        <li key={s.id} className={on ? "on" : undefined}>
                          <a href={`#${s.id}`} data-id={s.id} aria-current={on ? "location" : undefined} onClick={() => setSheet(false)}>
                            {s.label ? <span className="dx-nn">{s.label.replace(/^Rule /, "")}</span> : <span className="dx-nn">{s.icon ? <I name={s.icon} /> : null}</span>}
                            <span className="dx-nt">{s.title}</span>
                          </a>
                          {on && s.subs.length ? (
                            <ol className="dx-nsub">
                              {s.subs.map((x) => (
                                <li key={x.id}>
                                  <a href={`#${x.id}`} aria-current={x.id === sub ? "location" : undefined} onClick={() => setSheet(false)}>
                                    {x.title}
                                  </a>
                                </li>
                              ))}
                            </ol>
                          ) : null}
                        </li>
                      );
                    })}
                </ol>
              </div>
            ))}
          </nav>
        </div>
      </aside>

      <div className="dx-main" ref={body}>
        {children}
      </div>

      <aside className="dx-otp" aria-label="On this page">
        {cur ? (
          <div className="dx-otp-in">
            <p className="dx-ngt">On this page</p>
            <a className={`dx-otp-t${sub ? "" : " on"}`} href={`#${cur.id}`}>
              {cur.label ? `${cur.label}. ` : ""}
              {cur.title}
            </a>
            {cur.subs.length ? (
              <ol>
                {cur.subs.map((x) => (
                  <li key={x.id}>
                    <a href={`#${x.id}`} aria-current={x.id === sub ? "location" : undefined}>
                      {x.title}
                    </a>
                  </li>
                ))}
              </ol>
            ) : null}
            <div className="dx-otp-foot">
              <a href="#top">
                <I name="up" />
                Back to top
              </a>
              <a href="/api/rulings">
                <I name="code" />
                Open the JSON
              </a>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
