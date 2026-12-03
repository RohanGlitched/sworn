// Corrections and rule changes, newest first. One list for /about#corrections and /accuracy.
export const CORRECTIONS: { at: string; text: string }[] = [
  {
    at: "4 Dec 2026",
    text: "A published Jito ruling said a wallet \"never held\" the token. It rested on a failed read of the wallet's history (the public RPC refused the request, and the empty answer was taken as no history). That was a false negative. A read that fails, is capped or comes back empty is now ruled Can't check (read failed), never a negative fact; every ruling of that kind is re-read. Notice N-0003, which rested on it, was withdrawn by a degraded run rather than by a person; real notices are no longer withdrawn automatically.",
  },
  {
    at: "2 Dec 2026",
    text: "Notice N-0008 (Streamflow) withdrawn before any hand check. Its text stays private, as for every notice that was never reviewed; the withdrawal is sealed on devnet.",
  },
  { at: "2 Dec 2026", text: "Guard v2: a share of supply such as “52% of total supply” is no longer read as a total; dollar figures are never token amounts. This removed false Differs rulings on Meteora and Kamino before publication." },
  { at: "2 Dec 2026", text: "Multisig rule G-701 counts only members with the vote permission. Helium's council now reads correctly." },
  { at: "2 Dec 2026", text: "Supply rule S-101 treats a launch or cap figure as a ceiling, so burns since launch no longer read as Differs." },
  { at: "2 Dec 2026", text: "First full run of 14 filings and the first devnet seal." },
];

