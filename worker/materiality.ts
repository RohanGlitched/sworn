// When is a change in a watched wallet worth a re-ruling? (pure, tested on its own)
//
// W-201's own dust floor is "more than 0.01% of supply or $1,000", the smallest tolerance any
// wallet ruling applies. A change under both is noise (a few dust tokens landing in a wallet): it
// is counted, not ruled. The comparison is with the balance at the last re-ruling, not with the
// previous poll, so dust that adds up over many polls still triggers once it is material. A wallet
// that is emptied (or filled from nothing) is always material.
export const DUST_FRACTION_OF_SUPPLY = 0.0001; // 0.01%
export const DUST_USD = 1000;

export interface Moved {
  /** Balance (tokens) when the claim was last ruled, and now. */
  ruled: number;
  now: number;
  supply: number | null;
  priceUsd: number | null;
}

export function isMaterial(m: Moved): { material: boolean; delta: number; why: string } {
  const delta = Math.abs(m.now - m.ruled);
  if (delta === 0) return { material: false, delta, why: "no change" };
  if ((m.ruled > 0 && m.now === 0) || (m.ruled === 0 && m.now > 0)) return { material: true, delta, why: "emptied or filled" };
  const bySupply = m.supply && m.supply > 0 ? delta / m.supply : null;
  const usd = m.priceUsd ? delta * m.priceUsd : null;
  if (bySupply !== null && bySupply > DUST_FRACTION_OF_SUPPLY) return { material: true, delta, why: `${(bySupply * 100).toFixed(3)}% of supply` };
  if (usd !== null && usd > DUST_USD) return { material: true, delta, why: `about $${Math.round(usd)}` };
  // no supply and no price known: it cannot be called dust
  if (bySupply === null && usd === null) return { material: true, delta, why: "size unknown" };
  return { material: false, delta, why: "under 0.01% of supply and $1,000" };
}
