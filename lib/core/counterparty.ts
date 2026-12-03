// Who received tokens: a plain wallet, a Squads vault, or an account of a program. A program
// account is never called a wallet: a claim distributor, a vesting contract or a lock is named by
// its program, so "left for an undeclared wallet" is only ever said of a wallet.
import type { Fetchers } from "./fetchers";
import { logInstructions } from "./txparse";
import { short, SQUADS_V4_PROGRAM, SYSTEM_PROGRAM } from "./rpc";

export type CounterpartyKind = "wallet" | "program";

export interface Counterparty {
  address: string;
  kind: CounterpartyKind;
  program: string | null; // the owner program of a program account
  /** Plain words: "a claim distributor (program 9R2C…)", "Magna (vesting)", "a wallet". */
  name: string;
  /** Short words for a headline: "a claim distributor", "Magna vesting". */
  short: string;
  /** What the program did when the account was set up, if its logs say ("NewDistributor"). */
  setup?: string;
  setupTx?: string;
}

/** Programs whose accounts hold tokens for others. Names are the programs' own. */
export const PROGRAM_ACCOUNTS: Record<string, { name: string; short: string }> = {
  strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m: { name: "Streamflow (a vesting contract)", short: "a Streamflow contract" },
  magnaSHyv8zzKJJmr8NSz5JXmtdGDTTFPEADmvNAwbj: { name: "Magna (vesting)", short: "Magna vesting" },
  LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn: { name: "Jupiter Lock (a vesting escrow)", short: "Jupiter Lock" },
  LocktDzaV1W2Bm9DeZeiyz4J9zs4fRqNiYqQyracRXw: { name: "a token lock program (LocktD…)", short: "a lock program" },
  mERKcfxMC5SqJn4Ld4BUris3WKZZ1ojjWJ3A3J5CKxv: { name: "a merkle claim distributor (Jito's program)", short: "a claim distributor" },
  meRjbQXFNf5En86FXT2YPz1dQzLj4Yb3xK8u1MVgqpb: { name: "a merkle claim distributor (Jupiter's program)", short: "a claim distributor" },
  [SQUADS_V4_PROGRAM]: { name: "a Squads v4 multisig", short: "a Squads multisig" },
  SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu: { name: "a Squads v3 multisig", short: "a Squads multisig" },
  GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw: { name: "spl-governance (Realms)", short: "a Realms governance account" },
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: { name: "an Orca Whirlpool", short: "an Orca pool" },
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: { name: "a Raydium CLMM pool", short: "a Raydium pool" },
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": { name: "a Raydium AMM v4 pool", short: "a Raydium pool" },
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: { name: "a Raydium CPMM pool", short: "a Raydium pool" },
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: { name: "a Meteora DLMM pool", short: "a Meteora pool" },
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: { name: "a Meteora DAMM v2 pool", short: "a Meteora pool" },
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: { name: "a PumpSwap pool", short: "a PumpSwap pool" },
};

/** Words a program's own setup instruction uses, read from its logs. */
const SETUP_WORDS: [RegExp, string, string][] = [
  [/^NewDistributor$|^CreateDistributor$|^InitDistributor/i, "a claim distributor", "a claim distributor"],
  [/Vesting|Escrow|CreateStream|^Create$/i, "a vesting contract", "a vesting contract"],
  [/Stake|Staking/i, "a staking program", "a staking program"],
  [/Pool|Swap|Amm|Liquidity/i, "a liquidity pool", "a pool"],
];

/**
 * Classify the owner that received tokens. `tokenAccount` is the account the tokens landed in;
 * for an unknown program its first transaction's logs name what was set up there.
 */
export async function classify(fx: Fetchers, owner: string, tokenAccount?: string | null): Promise<Counterparty> {
  const a = await fx.account(owner);
  const prog = a.owner ?? null;
  if (!prog || prog === SYSTEM_PROGRAM) return { address: owner, kind: "wallet", program: null, name: "a wallet", short: "a wallet" };
  const known = PROGRAM_ACCOUNTS[prog];
  if (prog === SQUADS_V4_PROGRAM) return { address: owner, kind: "wallet", program: prog, name: known!.name, short: known!.short };
  let setup: string | undefined;
  let setupTx: string | undefined;
  let kindName: [string, string] | null = null;
  if (tokenAccount) {
    const sg = await fx.allSignatures(tokenAccount, 2);
    const first = sg.sigs.find((s) => !s.err);
    if (first) {
      const t = await fx.tx(first.signature);
      const names = logInstructions(t.tx);
      for (const n of names) {
        const hit = SETUP_WORDS.find(([re]) => re.test(n));
        if (hit) {
          setup = n;
          setupTx = first.signature;
          kindName = [hit[1], hit[2]];
          break;
        }
      }
    }
  }
  if (known) return { address: owner, kind: "program", program: prog, name: known.name, short: known.short, setup, setupTx };
  if (kindName) return { address: owner, kind: "program", program: prog, name: `${kindName[0]} (program ${short(prog, 4)})`, short: kindName[1], setup, setupTx };
  return { address: owner, kind: "program", program: prog, name: `an account of program ${short(prog, 4)}`, short: `a program account (${short(prog, 4)})`, setup, setupTx };
}
