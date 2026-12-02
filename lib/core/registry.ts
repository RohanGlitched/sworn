// The Solana filings in the register. Coingecko ids and mints were resolved on Dec 2 2026
// (Blockworks assetSlug → Coingecko /coins/{id} → platforms.solana); see SPEC §1.1.
export interface RegistryEntry {
  slug: string;
  issuer: string;
  ticker: string;
  coingeckoId: string;
  mint: string;
}

export const REGISTRY: RegistryEntry[] = [
  { slug: "jito", issuer: "Jito", ticker: "JTO", coingeckoId: "jito-governance-token", mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL" },
  { slug: "jupiter", issuer: "Jupiter", ticker: "JUP", coingeckoId: "jupiter-exchange-solana", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { slug: "raydium", issuer: "Raydium", ticker: "RAY", coingeckoId: "raydium", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" },
  { slug: "meteora", issuer: "Meteora", ticker: "MET", coingeckoId: "meteora", mint: "METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL" },
  { slug: "kamino", issuer: "Kamino", ticker: "KMNO", coingeckoId: "kamino", mint: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS" },
  { slug: "marinade", issuer: "Marinade", ticker: "MNDE", coingeckoId: "marinade", mint: "MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey" },
  { slug: "bonk", issuer: "Bonk", ticker: "BONK", coingeckoId: "bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { slug: "tensor", issuer: "Tensor", ticker: "TNSR", coingeckoId: "tensor", mint: "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6" },
  { slug: "wormhole", issuer: "Wormhole", ticker: "W", coingeckoId: "wormhole", mint: "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ" },
  { slug: "pump", issuer: "Pump", ticker: "PUMP", coingeckoId: "pump-fun", mint: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn" },
  { slug: "helium", issuer: "Helium", ticker: "HNT", coingeckoId: "helium", mint: "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux" },
  { slug: "render", issuer: "Render", ticker: "RENDER", coingeckoId: "render-token", mint: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof" },
  { slug: "drift", issuer: "Drift", ticker: "DRIFT", coingeckoId: "drift-protocol", mint: "DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7" },
  { slug: "metaplex", issuer: "Metaplex", ticker: "MPLX", coingeckoId: "metaplex", mint: "METAewgxyPbgwsseH8T16a39CQ5VyVxZi9zXiDPY18m" },
];

export const bySlug = (slug: string) => REGISTRY.find((r) => r.slug === slug);
