"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { I, Mark } from "./Icons";

const LINKS = [
  { href: "/register", label: "Register" },
  { href: "/notices", label: "Notices" },
  { href: "/agent", label: "Agent" },
  { href: "/docs", label: "Docs" },
  { href: "/accuracy", label: "Accuracy" },
  { href: "/pricing", label: "Pricing" },
];

export function openPalette() {
  window.dispatchEvent(new Event("sworn:palette"));
}

export function toggleTheme() {
  const d = document.documentElement;
  const next = d.getAttribute("data-theme") === "light" ? "dark" : "light";
  d.setAttribute("data-theme", next);
  try {
    localStorage.setItem("sworn-theme", next);
  } catch {}
}

export function Nav() {
  const path = usePathname() ?? "/";
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const home = path === "/";

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    if (!menu) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [menu]);

  const cur = (href: string) => (path === href || path.startsWith(href + "/") ? "page" : undefined);
  return (
    <>
      <header className={`nav${scrolled || menu ? " scrolled" : ""}${home ? "" : " solid"}`}>
        <div className="wrap nav-in">
          <Link className="brand" href="/" aria-label="Sworn home">
            <Mark />
            <span>Sworn</span>
          </Link>
          <nav className="links" aria-label="Main">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} aria-current={cur(l.href)}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="nav-r">
            <button className="kbar" type="button" onClick={openPalette} aria-label="Search filings and pages" aria-keyshortcuts="Control+K Meta+K">
              <I name="search" />
              <span className="kbar-t">Search filings</span>
              <kbd>
                <span className="k-mac">⌘</span>
                <span className="k-pc">Ctrl</span>K
              </kbd>
            </button>
            <button className="icon-btn theme-btn" type="button" onClick={toggleTheme} aria-label="Switch between dark and light theme">
              <I name="moon" className="i-moon" />
              <I name="sun" className="i-sun" />
            </button>
            <Link className="btn btn-primary btn-sm nav-cta" href="/register">
              Open register
            </Link>
            <button className="icon-btn menu-btn" type="button" aria-label="Menu" aria-expanded={menu} aria-controls="sheet" onClick={() => setMenu((m) => !m)}>
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>
      <div className="sheet" id="sheet" hidden={!menu}>
        <nav aria-label="Menu">
          <Link href="/">
            Home
          </Link>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={cur(l.href)}>
              {l.label}
            </Link>
          ))}
          <Link href="/demo">Live demo</Link>
          <Link href="/about">About</Link>
          <button type="button" className="sheet-row" onClick={toggleTheme}>
            Theme <small>Dark or light</small>
          </button>
        </nav>
        <div className="sheet-cta">
          <Link className="btn btn-primary" href="/register">
            Open the register
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setMenu(false);
              openPalette();
            }}
          >
            Search filings
          </button>
        </div>
      </div>
    </>
  );
}
