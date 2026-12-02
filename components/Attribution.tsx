import { CG_API, GT_SITE } from "@/lib/view/ui";

export function Attribution({ onchain = true }: { onchain?: boolean }) {
  return (
    <p className="attrib">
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
