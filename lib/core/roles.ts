// Wallet roles in classes, so a move between declared wallets can be read for what it is. A move
// between two wallets of the same class is internal. A move from a community, DAO or treasury
// wallet to a team or investor wallet crosses roles: Sworn asks why, as a question.

export type RoleClass = "insider" | "community" | "treasury" | "other";

const INSIDER = /\b(team|investors?|contributors?|founders?|advisors?|employees?|insiders?|core|early backers?|seed|private sale|strategic)\b/i;
const COMMUNITY = /\b(community|dao|ecosystem|grants?|incentives?|airdrops?|rewards?|users?|liquidity mining|emissions?)\b/i;
const TREASURY = /\b(treasury|reserve|foundation|unissued|unallocated|protocol)\b/i;

export function roleClass(role: string | null | undefined): RoleClass {
  const r = role ?? "";
  if (COMMUNITY.test(r)) return "community";
  if (INSIDER.test(r)) return "insider";
  if (TREASURY.test(r)) return "treasury";
  return "other";
}

/** Community/DAO or treasury tokens moving to a team/investor wallet. */
export function crossesRoles(fromRole: string | null | undefined, toRole: string | null | undefined): boolean {
  const a = roleClass(fromRole);
  const b = roleClass(toRole);
  return (a === "community" || a === "treasury") && b === "insider";
}

export const CLASS_WORD: Record<RoleClass, string> = {
  insider: "a team or investor wallet",
  community: "a community or DAO wallet",
  treasury: "a treasury or reserve wallet",
  other: "a declared wallet",
};
