import { CG_API, GT_SITE } from "@/lib/view/ui";

/** The attribution that sits near every number taken from Coingecko or the chain. */
export function Attribution({ onchain = true, className = "attrib" }: { onchain?: boolean; className?: string }) {
  return (
    <p className={className}>
      Data provided by <a href={CG_API}>Coingecko</a>
      {onchain ? (
        <>
          . On-chain data provided by <a href={GT_SITE}>GeckoTerminal</a> and Solana mainnet RPC.
        </>
      ) : (
        "."
      )}
    </p>
  );
}
