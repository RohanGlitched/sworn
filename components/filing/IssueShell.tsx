"use client";
// The filing page's claims list and the one ruling it shows. Without script every ruling is printed
// in turn and the list is plain anchors; with it, one ruling shows at a time, the hash follows the
// selection, and j/k move through the claims.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Verdict } from "@/lib/core/types";
import { Dot, V } from "@/components/ui/verdict";
import { SEL_EVENT } from "./AfShell";

export interface NavItem {
  id: string;
  verdict: Verdict;
  rule: string;
  sect: string;
  headline: string;
  n: number;
}

export function IssueShell({ groups, alias, children, total, held = 0 }: { groups: { v: Verdict; items: NavItem[] }[]; alias: Record<string, string>; children: ReactNode; total: number; held?: number }) {
  const ids = groups.flatMap((g) => g.items.map((x) => x.id));
  const [sel, setSel] = useState<string>(ids[0] ?? "");
  const main = useRef<HTMLDivElement>(null);
  const [js, setJs] = useState(false);

  const show = useCallback((id: string) => {
    main.current?.querySelectorAll<HTMLElement>("[data-rid]").forEach((el) => el.classList.toggle("on", el.dataset.rid === id));
  }, []);

  const pick = useCallback(
    (id: string, how: "click" | "key" | "hash" | "init") => {
      const lead = alias[id] ?? id;
      if (!ids.includes(lead)) return;
      setSel(lead);
      show(lead);
      window.dispatchEvent(new CustomEvent(SEL_EVENT, { detail: lead }));
      if (how !== "hash" && how !== "init" && location.hash !== `#${id}`) history.replaceState(null, "", `#${id}`);
      const m = main.current;
      if (!m) return;
      const top = m.getBoundingClientRect().top;
      const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 64;
      // keep the ruling's top in view when the page has scrolled past it, or on a phone where the list sits above
      if (how === "init" || top < navH || (how !== "key" && window.matchMedia("(max-width: 860px)").matches)) window.scrollTo({ top: window.scrollY + top - navH - 12, behavior: how === "key" || how === "init" ? "auto" : "smooth" });
    },
    [alias, ids, show],
  );

  useEffect(() => {
    setJs(true);
    const fromHash = (how: "hash" | "init") => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (h) pick(h, how);
    };
    fromHash("init");
    window.dispatchEvent(new CustomEvent(SEL_EVENT, { detail: (alias[decodeURIComponent(location.hash.slice(1))] ?? decodeURIComponent(location.hash.slice(1))) || ids[0] }));
    const onHash = () => fromHash("hash");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (document.querySelector(".pal")) return;
      if (e.key !== "j" && e.key !== "k") return;
      const i = ids.indexOf(sel);
      const next = ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === "j" ? 1 : -1)))];
      if (!next || next === sel) return;
      e.preventDefault();
      pick(next, "key");
      document.querySelector<HTMLElement>(`.fl-nav a[data-id="${next}"]`)?.scrollIntoView({ block: "nearest" });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, sel, pick]);

  const i = ids.indexOf(sel);
  return (
    <>
      <nav className="fl-nav" aria-label="Claims in this filing">
        <div className="fl-nav-h">
          <span>Rulings</span>
          <span className="n num">{ids.length}</span>
          {total !== ids.length ? <span className="n">on {total} claims</span> : null}
          {js ? (
            <span className="pos num" aria-live="polite">
              {i + 1} / {ids.length}
            </span>
          ) : null}
        </div>
        {groups.map((g) => (
          <div key={g.v} className="fl-nav-g">
            <div className="fl-nav-gh">
              <Dot v={g.v} />
              {V[g.v].n}
              <span className="n">{g.items.length}</span>
            </div>
            <ul>
              {g.items.map((x) => (
                <li key={x.id}>
                  <a
                    href={`#${x.id}`}
                    data-id={x.id}
                    aria-current={js && x.id === sel ? "true" : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                      e.preventDefault();
                      pick(x.id, "click");
                    }}
                  >
                    <span className="hl">{x.headline}</span>
                    <span className="mt">
                      <span className="mono">{x.rule}</span>
                      {x.sect ? <span>{x.sect}</span> : null}
                      {x.n > 1 ? <span>{x.n} claims</span> : null}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {held ? (
          <details className="fl-nav-held">
            <summary>
              <Dot v="under_review" />
              <span>
                {held} {held === 1 ? "claim" : "claims"} held for hand-check
              </span>
            </summary>
            <p>Published after a hand check and 48 hours&apos; notice to the issuer. Until then only the count is shown; a commitment to each is already in the seal.</p>
          </details>
        ) : null}
        <p className="fl-nav-k" aria-hidden="true">
          <kbd>j</kbd>
          <kbd>k</kbd> next and previous claim
        </p>
      </nav>
      <div className={`fl-main${js ? " js" : ""}`} ref={main}>
        {children}
        {js && ids.length > 1 ? (
          <div className="fl-pager">
            <button type="button" className="btn btn-ghost btn-sm" disabled={i <= 0} onClick={() => pick(ids[i - 1], "key")}>
              Previous claim
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={i >= ids.length - 1} onClick={() => pick(ids[i + 1], "key")}>
              Next claim
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
