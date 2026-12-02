"use client";
import { useEffect } from "react";

/** Long reference blocks are open on wide screens and folded on phones, where they would run to tens of screens. */
export function FoldOnPhone() {
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 600px)").matches;
    const folds = () => document.querySelectorAll<HTMLDetailsElement>("details.fold-phone");
    if (phone) folds().forEach((d) => d.removeAttribute("open"));
    // a link to one form (#W-201) opens it
    const openTarget = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      const d = el?.closest("details.fold-phone") as HTMLDetailsElement | null;
      if (d) d.open = true;
    };
    openTarget();
    window.addEventListener("hashchange", openTarget);
    // on wide screens the caption is only a caption
    const keep = (e: MouseEvent) => {
      if (window.matchMedia("(max-width: 600px)").matches) return;
      const s = (e.target as HTMLElement).closest("details.fold-phone > summary");
      if (s) e.preventDefault();
    };
    document.addEventListener("click", keep);
    return () => {
      window.removeEventListener("hashchange", openTarget);
      document.removeEventListener("click", keep);
    };
  }, []);
  return null;
}
