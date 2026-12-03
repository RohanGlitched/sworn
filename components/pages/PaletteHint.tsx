"use client";
import { openPalette } from "@/components/ui/Nav";
import { I } from "@/components/ui/Icons";

/** A button that opens the command palette, with the shortcut for this platform. */
export function PaletteHint() {
  return (
    <button type="button" className="nf-search" onClick={() => openPalette()}>
      <I name="search" />
      <span>Search filings and pages</span>
      <kbd className="pg-kbd">
        <span className="k-mac">⌘</span>
        <span className="k-pc">Ctrl</span> K
      </kbd>
    </button>
  );
}
