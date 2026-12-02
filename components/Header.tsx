"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "./Wordmark";

const NAV = [
  { href: "/register", label: "Register" },
  { href: "/notices", label: "Notices" },
  { href: "/agent", label: "Agent log" },
  { href: "/docs", label: "Docs" },
  { href: "/pricing", label: "Pricing" },
];

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    const set = document.documentElement.getAttribute("data-theme");
    if (set === "light" || set === "dark") setTheme(set);
    else setTheme(window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }, []);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={theme ? `Switch to ${next} theme` : "Switch theme"}
      onClick={() => {
        document.documentElement.setAttribute("data-theme", next);
        try {
          localStorage.setItem("sworn-theme", next);
        } catch {}
        setTheme(next);
      }}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor" />
      </svg>
    </button>
  );
}

export function Header() {
  const path = usePathname() || "/";
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const current = (href: string) => (path === href || path.startsWith(href + "/") ? "page" : undefined);
  return (
    <header className="site-header">
      <div className="wrap">
        <div className="bar">
          <Link href="/" className="wordmark" aria-label="Sworn, home">
            <Wordmark />
            Sworn
          </Link>
          <nav className="mainnav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={current(n.href)}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="header-tools">
            <ThemeToggle />
            <Link href="/register" className="btn primary">
              Open the register
            </Link>
            <button type="button" className="btn menu-btn" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)}>
              {open ? "Close" : "Menu"}
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" className="mobile-nav" aria-label="Main">
            {[{ href: "/", label: "Home" }, ...NAV, { href: "/demo", label: "Demonstration filing" }, { href: "/about", label: "About and right of reply" }].map((n) => (
              <Link key={n.href} href={n.href} aria-current={n.href === "/" ? (path === "/" ? "page" : undefined) : current(n.href)}>
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}
