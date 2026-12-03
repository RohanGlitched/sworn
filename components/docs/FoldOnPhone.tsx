"use client";
import { useEffect } from "react";

/** Long reference blocks are open on wide screens and folded on phones, where they would run to tens of screens. */
export function FoldOnPhone() {
  useEffect(() => {
    const phone = () => window.matchMedia("(max-width: 640px)").matches;
    const folds = () => document.querySelectorAll<HTMLDetailsElement>("details.fold-phone");
    if (phone()) folds().forEach((d) => d.removeAttribute("open"));
    // a link to one entry (#W-201), or to anything inside a fold, opens it
    const openTarget = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      const d = (el?.matches("details.fold-phone") ? el : el?.closest("details.fold-phone")) as HTMLDetailsElement | null;
      if (d) {
        d.open = true;
        requestAnimationFrame(() => el?.scrollIntoView({ block: "start" }));
      }
    };
    openTarget();
    window.addEventListener("hashchange", openTarget);
    // on wide screens the summary is only a caption, never a toggle
    const keep = (e: MouseEvent) => {
      if (phone()) return;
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
