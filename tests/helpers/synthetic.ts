// Synthetic transactions for parser and verifier tests: made-up addresses, made-up amounts, the
// same JSON shape the RPC returns (getTransaction, jsonParsed). They exercise the Streamflow
// decoder and the closeAccount / token-balance readers without describing any real filing.
import bs58 from "bs58";
import { STREAMFLOW_PROGRAM } from "../../lib/core/txparse";

export const SYN = {
  mint: "SynMint1111111111111111111111111111111111111",
  sender: "SynSender11111111111111111111111111111111111",
  senderTa: "SynSenderTa111111111111111111111111111111111",
  recipient: "SynRecipient1111111111111111111111111111111111",
  recipientTa: "SynRecipientTa111111111111111111111111111111",
  metadata: "SynMetadata11111111111111111111111111111111111",
  escrow: "SynEscrowTa11111111111111111111111111111111111",
  escrowOwner: "SynEscrowOwner111111111111111111111111111111",
  treasury: "SynTreasury111111111111111111111111111111111",
  createSig: "synCreateSig1111111111111111111111111111111111111111111111111111111111111111111111111",
  cancelSig: "synCancelSig1111111111111111111111111111111111111111111111111111111111111111111111111",
  startUnix: 1_760_000_000,
  cancelUnix: 1_780_000_000,
  deposited: 250e12, // raw units at 6 decimals: 250,000,000 tokens
  returned: 104_000_000,
};

const u64 = (n: number) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(Math.round(n)));
  return b;
};

/** Streamflow Create instruction data: discriminator, start, deposited, period, per-period, cliff, cliff amount, flags, name. */
export function createData(opts: { start?: number; deposited?: number; period?: number; perPeriod?: number } = {}) {
  const b = Buffer.alloc(130);
  Buffer.from("181ec828051c0777", "hex").copy(b, 0);
  u64(opts.start ?? SYN.startUnix).copy(b, 8);
  u64(opts.deposited ?? SYN.deposited).copy(b, 16);
  u64(opts.period ?? 86400).copy(b, 24);
  u64(opts.perPeriod ?? 228_310_502_283).copy(b, 32);
  u64(opts.start ?? SYN.startUnix).copy(b, 40);
  u64(0).copy(b, 48);
  b[56] = 1; // cancelable by sender
  Buffer.from("synthetic stream").copy(b, 62);
  return b;
}

const tb = (accountIndex: number, owner: string, ui: string) => ({ accountIndex, mint: SYN.mint, owner, uiTokenAmount: { uiAmountString: ui, decimals: 6 } });

export function syntheticCreate() {
  return {
    slot: 1000,
    blockTime: SYN.startUnix,
    meta: { err: null, preTokenBalances: [], postTokenBalances: [tb(4, SYN.escrowOwner, "250000000")], logMessages: [] },
    transaction: {
      message: {
        accountKeys: [SYN.sender, SYN.senderTa, SYN.recipient, SYN.metadata, SYN.escrow, SYN.recipientTa, SYN.treasury].map((pubkey) => ({ pubkey })),
        instructions: [{ programId: STREAMFLOW_PROGRAM, data: bs58.encode(createData()), accounts: [SYN.sender, SYN.senderTa, SYN.recipient, SYN.metadata, SYN.escrow, SYN.recipientTa, SYN.treasury] }],
      },
    },
  };
}

/** Cancel: the escrow account is closed and its remaining tokens go back to the sender's token account. */
export function syntheticCancel() {
  const keys = [SYN.sender, SYN.escrow, SYN.senderTa];
  return {
    slot: 2000,
    blockTime: SYN.cancelUnix,
    meta: {
      err: null,
      preTokenBalances: [tb(1, SYN.escrowOwner, String(SYN.returned)), tb(2, SYN.sender, "5")],
      postTokenBalances: [tb(2, SYN.sender, String(SYN.returned + 5))],
      logMessages: [],
    },
    transaction: {
      message: {
        accountKeys: keys.map((pubkey) => ({ pubkey })),
        instructions: [
          { programId: STREAMFLOW_PROGRAM, data: bs58.encode(Buffer.concat([Buffer.from("e8dbdf29dbecdcbe", "hex"), Buffer.alloc(8)])), accounts: [SYN.sender, SYN.escrow, SYN.senderTa] },
          { parsed: { type: "closeAccount", info: { account: SYN.escrow, destination: SYN.sender, owner: SYN.escrowOwner } }, programId: "Tokenkeg" },
        ],
      },
    },
  };
}
