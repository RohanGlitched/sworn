import bs58 from "bs58";

/** Looks like a real address, not joined words: has a digit, an upper- and a lower-case letter. */
export function plausibleAddress(s: string): boolean {
  return /\d/.test(s) && /[A-Z]/.test(s) && /[a-z]/.test(s);
}

export function isPubkey(s: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
}

export interface FoundAddress {
  address: string;
  writtenAs: string; // as it appears in the filing (may contain spaces or a glued word)
  repaired?: "joined" | "trimmed";
}

/**
 * Find every base58 32-byte address in a piece of filing text.
 * - Table cells: spaces inside the cell are removed first (Jito/Metaplex split addresses).
 * - A trailing capitalised word glued to an address (Jupiter "…HXVJupiter") is trimmed.
 */
export function findAddresses(text: string, opts: { cell?: boolean } = {}): FoundAddress[] {
  const out: FoundAddress[] = [];
  const seen = new Set<string>();
  const add = (f: FoundAddress) => {
    if (seen.has(f.address)) return;
    seen.add(f.address);
    out.push(f);
  };
  const scan = (src: string, joinedFrom?: string) => {
    const re = /[1-9A-HJ-NP-Za-km-z]{32,60}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const run = m[0];
      if (run.length <= 44 && isPubkey(run) && plausibleAddress(run)) {
        add({ address: run, writtenAs: joinedFrom ?? run, repaired: joinedFrom && joinedFrom !== run ? "joined" : undefined });
        continue;
      }
      const glued = run.match(/^(.*?)([A-Z][a-z]{2,})$/);
      if (glued && glued[1].length >= 32 && glued[1].length <= 44 && isPubkey(glued[1]) && plausibleAddress(glued[1])) {
        add({ address: glued[1], writtenAs: run, repaired: "trimmed" });
      }
    }
  };
  scan(text);
  if (opts.cell) {
    // A table cell: join space-separated fragments if the joined string is an address.
    // only cells made of a few base58 fragments (e.g. "HLksszpjGgiRb yumXyQe5Vpm JLuJEnf6YcRz ghyDc8Fo")
    const frags = text.trim().split(/\s+/);
    const joined = frags.join("");
    const fragmentCell = frags.length >= 2 && frags.length <= 6 && frags.every((f) => /^[1-9A-HJ-NP-Za-km-z]{4,}$/.test(f)) && joined.length >= 32 && joined.length <= 44;
    if (fragmentCell) {
      const re = /[1-9A-HJ-NP-Za-km-z]{32,60}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(joined))) {
        const run = m[0];
        if (run.length <= 44 && isPubkey(run) && plausibleAddress(run) && !seen.has(run)) add({ address: run, writtenAs: text.trim(), repaired: "joined" });
      }
    }
  }
  return out;
}
