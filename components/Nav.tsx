"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { Palette, type PaletteItem } from "./Palette";

const NAV = [
  { href: "/register", label: "Register" },
  { href: "/notices", label: "Notices" },
  { href: "/agent", label: "Agent" },
  { href: "/docs", label: "Docs" },
  { href: "/pricing", label: "Pricing" },
];

export function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
  }, []);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={`Switch to the ${next === "light" ? "daylight" : "dark room"} theme`}
      title={next === "light" ? "Daylight" : "Dark room"}
      onClick={() => {
        document.documentElement.setAttribute("data-theme", next);
        try {
          localStorage.setItem("sworn-theme", next);
        } catch {}
        setTheme(next);
        window.dispatchEvent(new Event("sworn:theme"));
      }}
    >
      {theme === "dark" ? (
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <path key={a} d="M10 1.8v2.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" transform={`rotate(${a} 10 10)`} />
          ))}
        </svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M15.8 12.6A6.6 6.6 0 0 1 7.4 4.2a6.6 6.6 0 1 0 8.4 8.4z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

export function Nav({ items, mac: macFromServer = false }: { items: PaletteItem[]; mac?: boolean }) {
  const path = usePathname() || "/";
  const [menu, setMenu] = useState(false);
  const [pal, setPal] = useState(false);
  const [solid, setSolid] = useState(false);
  const [mac, setMac] = useState(macFromServer);
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent));
    const on = () => setSolid(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPal((p) => !p);
      }
    };
    const openPal = () => setPal(true);
    window.addEventListener("keydown", key);
    window.addEventListener("sworn:palette", openPal);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("keydown", key);
      window.removeEventListener("sworn:palette", openPal);
    };
  }, []);
  const current = (href: string) => (path === href || path.startsWith(href + "/") ? "page" : undefined);
  return (
    <>
      <header className={`nav${solid || menu ? " solid" : ""}`}>
        <div className="nav-in">
          <Link href="/" className="brand" aria-label="Sworn, home">
            <Logo />
            <span>Sworn</span>
          </Link>
          <nav className="nav-links" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={current(n.href)}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="nav-tools">
            <button type="button" className="check-btn" onClick={() => setPal(true)} aria-label="Check a token (search the register)" aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}>
              <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
                <circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
                <path d="M11.6 11.6L16 16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <span className="check-label">Check a token</span>
              <kbd className="check-kbd">
                <span className="k-mac">⌘K</span>
                <span className="k-pc">Ctrl K</span>
              </kbd>
            </button>
            <ThemeToggle />
            <Link href="/register" className="btn btn-paper btn-sm nav-cta">
              Open the register
            </Link>
            <button type="button" className="icon-btn menu-btn" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu((m) => !m)} aria-label={menu ? "Close the menu" : "Open the menu"}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                {menu ? <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /> : <path d="M3 6.5h14M3 13.5h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />}
              </svg>
            </button>
          </div>
        </div>
        {menu && (
          <nav id="menu" className="menu" aria-label="Main">
            {[{ href: "/", label: "Home" }, ...NAV, { href: "/demo", label: "Demonstration filing" }, { href: "/about", label: "About Sworn" }].map((n) => (
              <Link key={n.href} href={n.href} aria-current={n.href === "/" ? (path === "/" ? "page" : undefined) : current(n.href)}>
                {n.label}
              </Link>
            ))}
            <Link href="/register" className="btn btn-paper">
              Open the register
            </Link>
          </nav>
        )}
      </header>
      <Palette items={items} open={pal} onClose={() => setPal(false)} />
    </>
  );
}
