# Sworn: product, agent and design spec

Long Tail (Coingecko API x Superteam), **AI Agents track**. Spec written Dec 2 2026. Build Dec 3 → Dec 15. **Deadline Dec 15 23:59 UTC = Dec 16 05:29 IST** (our cut-off: Dec 15 20:00 IST). Results Dec 22.

Inputs: `../BRIEF.md`, `RESEARCH.md`, `PLAYBOOK.md` (A–F, L, M, N, R). Raw evidence: `filings/*.md` (14 TTF filings), `spikes/2026-12-02/` (spike scripts + 31 raw API responses; scripts read the key from `../.env.local`, no key in any file).

---

## 0. Decisions in one screen

| Question | Decision |
|---|---|
| Who it is for | Exchange listing/compliance analysts (Transparency Alliance members: Coinbase, Kraken, Binance.US) and fund research desks who rely on TTF filings that **nobody verifies**. Issuers and other agents second. |
| The job | "Tell me, continuously, which statements in this token's filing are contradicted by the chain, and tell me within a minute when an insider wallet breaks one." |
| What the agent does on its own | Discovers new filings (Blockworks sitemap, daily), extracts every machine-checkable claim (Gemini Flash on Vertex, cited to the exact sentence), runs a deterministic verifier per claim (Coingecko + Solana RPC), rules, watches declared wallets around the clock, files notices, attests each ruling on Solana mainnet, logs why. |
| Grounding rule | The model **reads**; code **rules**. Every number on a ruling links to the exact call (URL or RPC method + params, response hash, slot, timestamp). A claim whose quote is not verbatim in the filing is struck. |
| Verdicts | Holds · Differs · Breached · Changed since filing · Doesn't add up · Can't check (each defined in §3.3). Never "false", never "fraud". "Explanation requested" is attached to every Differs/Breached/Doesn't add up. |
| Solana use (real, mainnet) | Declared-wallet reads and live watch (RPC + websocket), **mainnet Memo attestations** of every ruling (Merkle root hourly + one per material event), a **Countersign/Reply Blink** that lets an issuer answer from the declared wallet itself (authenticated right of reply), a demonstration token with a TTF-style filing whose breach is staged live and labelled, x402 USDC-on-Solana paid query endpoint (stretch). |
| Coingecko use | `/coins/{id}`, `/coins/{id}/supply_breakdown`, onchain token info (authorities, holders), `top_holders`, `holders_chart`, wallet `balances` and `transfers`, token/pool `trades` (buybacks), `/simple/price` (USD size of every discrepancy), `/coins/{id}/history` (state at the filing date). Analyst key, ~30k credits/month budget (§3.7). |
| Hosting | Next.js App Router on Vercel Hobby (site, API, MCP, Blinks). Always-on worker on a GCP e2-micro VM (watcher websockets, scheduler, extraction, attestations). Storage: one GCS bucket (public-read `public/`, private `state/`), no shared monthly cap. |
| Signature moment | The real Jito filing set as a typed affidavit; its claims are checked live, one by one, on page load; each gets a stamped ruling in the margin and an exhibit tab with the exact call; the page ends with a blind notarial seal that links to the Solana attestation. |
| Spend | Gemini ≈ $2–5/month at register scale. SOL: 0.15 SOL required (~$11 at $72.86), +0.2 SOL optional. No other spend. |

---

## 1. Research results

### 1.1 Where the filings live (measured Dec 2)

- Filing pages `https://blockworks.com/token-transparency/filing/<slug>` returned 200 to plain `curl -A Mozilla/5.0` (14 of 14 fetched, ~0.7 s spacing; no 429). The page is a Next.js pages-router app: `<script id="__NEXT_DATA__">` holds `props.pageProps.filing` (id, frameworkType B1/B2, ttfVersion, filedDate, filingStatus current/stale, gap count, **assetSlug = the Coingecko coin id** for Jito: `jito-governance-token`) and `props.pageProps.markdownDownload.markdown` (the whole filing as Markdown). **Ingestion needs no scraping of HTML and no LLM to find the text.**
- The index `https://blockworks.com/token-transparency` 301s to `app.blockworks.com/disclosures`, which returned **429**. Discovery instead: `https://blockworks.com/sitemap-0.xml` + `sitemap-1.xml` list **206 filing slugs** (Dec 2). Solana membership is decided by code: page `assetSlug` → Coingecko `/coins/{id}` → `platforms.solana` present.
- Solana filings fetched and saved (`filings/<issuer>.md`, each with a header comment: source URL, fetch date, filing id, version, status):

| File | Issuer / ticker | TTF | Filed | Status (Blockworks) | Mint | Coingecko id |
|---|---|---|---|---|---|---|
| jito.md | Jito JTO | B2 v2.0 | 2026-06-18 | current, 4 gaps | jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL | jito-governance-token |
| jupiter.md | Jupiter JUP | B2 v1.0 | 2025-08-19 | current, 1 gap | JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN | jupiter-exchange-solana |
| raydium.md | Raydium RAY | B2 v1.0 | 2025-08-19 | current, 7 gaps | 4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R | raydium |
| meteora.md | Meteora MET | B1 v1.1 | 2026-02-18 | **stale**, 1 gap | METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL | meteora |
| kamino.md | Kamino KMNO | B1 v1.1 | 2026-09-28 | current, 7 gaps | KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS | kamino |
| marinade.md | Marinade MNDE | B2 v1.0 | 2025-08-19 | current, 3 gaps | MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey | marinade |
| bonk.md | Bonk BONK | B1 v1.1 | 2026-09-08 | current, 8 gaps | DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 | bonk |
| tensor.md | Tensor TNSR | B1 v1.1 | 2026-09-28 | current, 5 gaps | TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6 | tensor |
| wormhole.md | Wormhole W | B1 v1.1 | 2026-08-14 | current, 8 gaps | (none in filing) 85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ via Coingecko | wormhole |
| pump.md | Pump PUMP | B1 v1.1 | 2026-09-21 | current, 8 gaps | pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn (Token-2022) | pump-fun |
| helium.md | Helium HNT | B1 v1.1 | 2026-10-12 | current, 6 gaps | hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux | helium |
| render.md | Render RENDER | B1 v1.1 | 2026-07-15 | current, 7 gaps | rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof | render-token |
| drift.md | Drift DRIFT | B1 v1.1 | 2026-10-19 | current, 6 gaps | DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7 | drift-protocol |
| metaplex.md | Metaplex MPLX | B2 v2.0 | 2026-06-18 | current, 3 gaps | METAewgxyPbgwsseH8T16a39CQ5VyVxZi9zXiDPY18m | metaplex |

Not Solana: `sonic` (Sonic S, ex-Fantom) fetched and discarded. Further Solana candidates in the sitemap to run through the pipeline on day 2: cloud (Sanctum), dogwifhat, doublezero, flash-trade, metadao, ore, streamflow, umbra, zebec-network, ai-rig-complex, avici, solomon, loyal, slop-cash. Expect ~20–25 Solana filings at launch.

Filing formats differ: TTF v1.0 (19 questions, wallets in §9 "Labelled Unissued Token Wallets"), v1.1 B1 (13 questions, no wallet table), v2.0 B2 (19 questions, wallet table in §11). The extractor is format-agnostic but section names are kept for citations.

### 1.2 Claim catalogue (core four, done by hand)

Verifier codes refer to §3.4. "CG" = Coingecko Pro, "RPC" = Solana mainnet JSON-RPC.

**Jito (JTO)**

| # | Sec | Claim (exact numbers) | Type | Verifier | Source call |
|---|---|---|---|---|---|
| J1 | 11 | Foundation Wallet `HLksszpjGgiRbyumXyQe5VpmJLuJEnf6YcRzghyDc8Fo`, multisig, holds unissued tokens | declared wallet | W-201 | RPC `getTokenAccountsByOwner`; CG `/onchain/wallets/{a}/balances`, `/onchain/networks/solana/wallets/{a}/transfers` |
| J2 | 11 | DAO Treasury Wallet `5eosrve6LktMZgVNszYzebgmmC7BjLK8NoWyRQtcmGTF`, DAO-controlled | declared wallet | W-201 | same |
| J4 | 7(a) | Initial float 532,857,143; initial circulating 115,000,000 | supply at TGE | S-104 (history) | CG `/coins/{id}/history?date=07-12-2023` |
| J5 | 7(b) | Airdrop 100,000,000; Foundation 250,000,000; DAO 232,857,143; core contributors 245,000,000 | allocation | A-301 (arithmetic) | none |
| J6 | 8 | "Of the 245 million tokens allocated to Labs, 136 million had vested as of Q1 2026"; 12-month cliff, 3-year vest from 2023-12-07 | vesting | V-401 | arithmetic + W-202 if a vesting wallet is declared (none is) |
| J7 | 12 | MM loans: Ampersan 0.20%, GSR 0.24%, IMC 0.15% (12 months, loan + call option) → total 0.59% = 5.9M JTO | MM loans | M-501 | Can't check (no loan wallets declared); arithmetic only |
| J8 | 3(d) | 100% of protocol revenue to buybacks for 6 months | buyback | B-601 | Can't check (no buyback wallet declared) |
| J9 | 19 | Mint `jtojtome…f9mCL`, direct issuance | mint | T-001 | RPC `getAccountInfo`; CG token info |
| J10 | 3(b) | Security Council 4-of-7 spl-governance | threshold | G-701 | Can't check (no address given) |

**Jupiter (JUP)**: J-wallets in §9/§18: Team Cold `61aq585V8cR2sZBeawJFt2NPqmN7zDi1sws4KLs5xHXV` (written in the filing glued to the next line as `…HXVJupiter`), Team Hot `CbU4oSFCk8SVgW23NLvb5BwctvWcZZHfxRD6HudP8gAo`, Burn Multisig `8gMBNeKwXaoNi9bhbVUWFt4Uc5aobL9PeYMXfYDMePE2`, Community Cold `EXJHiMkj6NRFDfhWBMKccHNwdSpCT7tdvQeRf87yHm6T`, Community Hot `FVhQ3QHvXudWSdGix2sdcG47YmrmUxRhf3KCBmiKfekf`, Litterbox `6tZT9AUcQn4iHMH79YZEXSy55kDLQ4VbA3PMtfLVNsFX` (W-201 each). §8: 2B team, 30% burnt → 1.4B; 12/36 cliffed 2025-01-31 = 466,666,667.37; 5 × 38,888,888.95 Feb–Jun 2025 (A-302 + V-401). §16: Kbit 6M (0.086% post-burn), Wintermute 15M (0.214%), DWF 20M (0.286%), 2-year terms, call options 2M/5M/20M (A-302 against 7B post-burn supply; M-501 can't check wallets). §2: half of on-chain revenue to Litterbox to accumulate JUP (B-602: Litterbox balance trend via CG transfers). "Insider tokens vested on chain via Jupiter Lock" (V-403: lock escrows, stretch).

**Raydium (RAY)**: §7: hard cap 555,000,000; Mining Reserve 188,700,000 (34%), Partnership & Growth 166,500,000 (30%), Team 111,000,000 (20%), Liquidity 44,000,000 (6%), Community & Seed 33,300,000 (6%), Advisors 11,100,000 (6%). §8/§18: non-circulating supply is the Treasury `8pFhUqCU7Fkxfg2DLytRDf7a9oK4XGtN92PrYwtVQc6G` (W-203: wallet balance vs CG total − circulating). §18: Buybacks `DdHDoz94o2WJmD9myRobHCwtx1bESpHTd4SSPe6VEZaz` (B-602). §2: 12% of trading fees to RAY buybacks (B-601: direction checkable, rate not). §15: seed fully vested "February 21, 2023" (A-303 date consistency). §19 mint (T-001).

**Meteora (MET)**: §6: 1,000,000,000 fixed; 480,000,000 circulating at TGE (48%); ten buckets with % unlocked at TGE; Team 18% and Meteora Reserve 34%: 1-month cliff, 72-month vest; airdrop executed 2025-10-23 (S-105: expected circulating on the schedule vs CG circulating). §8: MM loans Tophash 0.6%, Selini 0.4% (12 months). §9: exchange allocations Binance 0.52%, OKX 0.15%, Bybit 0.106%, Kraken 0.01145%, Bithumb 0.01%; "2,000,000 BNB security deposit" (flag for human review: implausible unit). No wallet addresses in the filing other than the mint.


Extraction traps found (each becomes a fixture): addresses split by spaces inside table cells (Jito, Metaplex: `HLksszpjGgiRb yumXyQe5Vpm JLuJEnf6YcRz ghyDc8Fo`), an address glued to the next word (Jupiter `…HXVJupiter`), numbers with broken grouping (`1,400,000,00 (1.4B)`), words for numbers (`4.43 trillion`, `21 percent`, `140.5mm`), "as of" dates after the filed date (Kamino 2026-10-06 vs filed 2026-09-28; Pump 2026-10-06 vs 2026-09-21), addresses only inside link URLs, Squads multisig vs vault PDA ("vault of Squads v4 multisig X"), program ids that are not wallets, three chains in one table (Render), drafting boilerplate left in an answer (Wormhole "must be refreshed at publication").

### 1.3 Hand-checks against live data (Dec 2 2026, UTC)

All values from the saved responses in `spikes/2026-12-02/responses/` or the RPC log reproduced by `spikes/2026-12-02/rpc.py`. ~40 Coingecko credits used.

| Time (UTC) | Claim | Live value | Source | Ruling a verifier would give |
|---|---|---|---|---|
| 08:53:05 | J9/J3 JTO mint authority none, freeze none | mintAuthority null, freezeAuthority null; supply **985,840,287.62** at slot 476,508,280 | RPC getAccountInfo; CG token info `mint_authority: "no"`, `freeze_authority: "no"` (two sources agree) | Holds |
| 08:52:27 | J3 1B supply | CG `total_supply` 1,000,000,000 but chain 985,840,287.62 (14,159,712 JTO burned); CG circulating 550,460,279.3; supply_breakdown `outstanding_supply` 755,849,097.49 | CG `/coins/jito-governance-token`, `/supply_breakdown` | Holds (launch supply), note: Coingecko total lags chain by 14.16M |
| 08:53:32 | J2 DAO Treasury holds JTO | **210,135,743.88 JTO** in 2 token accounts; also #1 in CG `top_holders` (21.3154%; CG's % uses on-chain supply as denominator) | RPC getTokenAccountsByOwner; CG `/onchain/wallets/5eos…/balances?networks=solana` = 210,135,743.877730777 (agree to 9 dp) | Holds |
| 08:54:00 | Raydium: non-circulating = Treasury 8pFh… | Treasury **282,662,120.31 RAY**; CG total − circulating = 554,997,258.10 − 269,963,496.38 = **285,033,761.73**; gap 2,371,641 (0.83%) | RPC; CG `/coins/raydium`; CG wallet balances = 282,662,120.307711 | Holds (tolerance 2%) |
| 08:53:39 | Raydium buyback wallet DdHD… | 89,011,615.56 RAY (6 accounts) | RPC | Holds (exists, accumulating; rate "Can't check") |
| 08:53:05 | Raydium 555M hard cap, no mint | supply 554,997,258.10, mint/freeze null | RPC; CG max_supply 555,000,000 | Holds |
| 08:53:57 | Meteora schedule: 480M at TGE + 520M over 72 months, 1-month cliff | 13.31 months since 2025-10-23 → expected 568.9M (vest after cliff) to 576.1M (vest from TGE); CG circulating **571,796,674.95**; chain supply 997,722,854.55 | CG `/coins/meteora`; RPC | Holds (inside the band) |
| 08:53:34 | Jupiter declared wallets | Team Cold 1,682,700,001.58; Team Hot 126,376,933.04; Burn Multisig 373,616.87; Community Cold 1,700,000,000.11; Community Hot 173,404,950.75; Litterbox 195,994,865.04 JUP | RPC | Each wallet exists and holds JUP: Holds. Team Cold holding more than the 1.4B team allocation needs a label: Explanation requested (not a breach). |
| — | Jupiter arithmetic: 12/36 × 1.4B = 466,666,667.37 | exact 466,666,666.67 (Δ 0.70 JUP); 1.4B/36 = 38,888,888.89 vs 38,888,888.95 | arithmetic | Holds within rounding tolerance (show Δ) |
| 08:54:55 | Marinade "1 billion token supply, minting disabled" | supply **699,996,738.37**, mint authority null | RPC; CG total 699,996,738.37 | **Changed since filing**: 300,000,000 MNDE burned (MIP-14, executed early Sept 2025) after the 2025-08-19 filing; minting disabled Holds |
| 08:53:05 | Tensor "21.6% of supply burned 2025-11-21" | supply 783,790,726.31 vs 1B − 216M = 784,000,000 (209,274 later burns); mint authority `7rtye8sy…` (not null, matches "supply not immutable") | RPC | Holds |
| 08:53:05 | Render "freeze authority remains in place" | freezeAuthority `3LNxAhNn…`, mintAuthority `CFyeujXV…` | RPC; CG token info freeze "yes" | Holds |
| 08:53:05 | Metaplex "mint authority held by the DAO" | mintAuthority = `BHkk3RTd4Ue6JnqXpa9QHTXbn575ycR8hxVmYx4E254k` = filing's DAO Treasury 1 (DAO Security Council multisig) | RPC | Holds |
| 08:54:47 | Metaplex DAO Treasury 2 "13% of supply (June 2026)" | 145,760,905.02 MPLX = 14.58% | RPC | Changed since filing (grew; consistent with stated ongoing buybacks) |
| 08:53:05 | Helium supply 194,024,144 on 2026-10-06 + ~196,000/day (HIP 149) | 205,613,238.42 (+11,589,094 in 57 days = 203.3k/day; schedule ≈197.6k/day incl. base emission) | RPC | Holds (≤5%) |
| 08:53:05 | Pump 837,083,069,757 total (2026-08-28), buyback-and-burn | 819,242,944,962.10 (−17.84B since) | RPC | Changed since filing (direction matches the burn commitment) |
| 08:53:05 | KMNO, DRIFT, BONK, PUMP "mint and freeze authority null" | all null | RPC + CG token info | Holds (4 of 4) |

Additional facts measured: Coingecko `supply_breakdown.non_circulating_wallets` is `[]` for JTO, RAY, MET, JUP: Coingecko does not list issuers' non-circulating wallets, which filings declare (a data-partner angle, §5). CG wallet transfers returns Solana SPL transfers with tx hash, from/to, amount, block (verified on the Jito Foundation tx). CG `/onchain/wallets/{a}/balances` needs `?networks=solana` (path without `/networks/solana/`). `holders_chart?days=30` returns daily holder counts. `trades` returns the last 300 trades with `tx_from_address` (buyback detection by sender). WebSocket channels (Analyst: 10 connections, 100 subs/channel, 0.1 credit per message): CGSimplePrice, OnchainSimpleTokenPrice, OnchainTrade, OnchainOHLCV, OnchainPoolStats. No wallet-transfer stream, so the sub-minute watcher uses Solana RPC (§3.6).

### 1.4 The Jito "827.9M vs 532.9M" note: what is actually true

The RESEARCH note's framing was wrong; there is a real inconsistency, but a different one:

- §7(b) lists four recipient categories: 100,000,000 + 250,000,000 + 232,857,143 + 245,000,000 = **827,857,143**, against the **1,000,000,000** launch supply in §7(a). **172,142,857 JTO (17.2%) is assigned to no category.**
- Jito's own docs (jito.network/docs/governance/the-jito-governance-token-jto) list **Investors 16.2% = 162,142,857** and Community Growth 342,857,143 (= 100M airdrop + **242,857,143**). So the filing omits the investor allocation entirely (consistent with §15 "Jito does not disclose" prior sales) and its DAO figure is **10,000,000 lower** than the docs imply. 827,857,143 + 162,142,857 = 990,000,000: 10M still unaccounted.
- 532,857,143 is the stated **initial float**, a different quantity, so "827.9M vs 532.9M" is not a contradiction. The float cannot be reconstructed from the listed categories (100 + 250 + 232.857 = 582.857M; 1B − 245M − 162.143M = 592.857M); the filing gives no derivation. Ruling: Doesn't add up (allocation sum), Can't check (float derivation).
- J6 "136M of 245M vested as of Q1 2026": 27.76 months after TGE, a 3-year vest including a 12-month cliff gives 188.9M; a 12-month cliff then 36 months gives 107.3M. 136M fits neither alone; post-TGE grants are mixed in. Ruling: Can't check (needs grant dates), arithmetic shown.


Defamation discipline: only Differs/Doesn't add up/Breached carry "explanation requested"; wording is "the filing says X; the chain shows Y at slot Z"; every real-issuer notice is hand-checked before it is public; every ruling page carries a right-of-reply (§3.8).

---

## 2. Product

### 2.1 Users and the week-one use

| User | Their problem today | What Sworn does for them next week |
|---|---|---|
| Listing/compliance analyst at an Alliance exchange | Filings are self-reported; Blockworks "reviews completeness only and does not verify or warrant the accuracy of individual answers" (footer of every filing). Checking wallets by hand takes hours per token and goes stale the next day. | A register of every Solana filing with a ruling per claim, evidence attached, and a notice within a minute when a declared insider wallet moves. |
| Fund research desk | Tokenomics diligence from PDFs and dashboards that disagree. | Diff between what the issuer swore and the chain, priced in USD, exportable; follow a token. |
| Issuer (IR / foundation ops) | Can't prove their filing is accurate; can't answer a discrepancy credibly. | Countersign declared wallets on-chain; reply to notices from the wallet itself; a public "continuously checked" record. |
| Another agent | No API for "is this token's disclosure true right now?" | MCP tools and a paid x402 endpoint returning signed ruling bundles. |

### 2.2 Core flows (judge path first)

1. Landing → the live Jito sheet checks itself (≈8 s) → "Open the register" (primary action right after the sheet on phones).
2. Register → pick a filing → ruling page (document + margin rulings + exhibits) → open an exhibit → "Re-run this check" (live call, diffed against the stored ruling).
3. Demonstration filing → "Stage the breach" → watch the notice arrive (target < 60 s, typically ~5–15 s) → attestation tx on Solana Explorer → "Cure" restores state.
4. Notices feed → a notice → X-ready text, right-of-reply Blink.
5. Agent log → "what the agent did and why" for the last 24 h with every call.
6. Docs → methodology, verifier schedule, API/MCP, data sources, limits.

### 2.3 Naming in the UI

Product: Sworn. A filing's page: "Ruling". A row in a ruling: "Claim". The evidence: "Exhibit A/B/C" (letters are a real sequence per ruling). An event: "Notice". The on-chain hash: "Seal". The issuer's response: "Reply". Actions keep their names end to end ("Stage the breach" → "Breach staged"; "Re-run this check" → "Re-run finished").

---

## 3. Agent architecture

### 3.1 Shape

```
                Blockworks sitemap/pages            Coingecko Pro (Analyst)         Solana mainnet RPC (+ws)
                        │                                   │                                 │
  ┌─────────────────────▼───────────────────────────────────▼─────────────────────────────────▼──────────┐
  │ WORKER (GCP e2-micro VM, Node 22, systemd)                                                            │
  │  clerk     daily: sitemap → new/amended filing? → fetch __NEXT_DATA__ markdown → store version       │
  │  reader    Gemini Flash (Vertex, JSON schema) → claims[] with section + verbatim quote               │
  │  guard     quote-in-text check · base58/32-byte check · number parse · regex sweep for missed addrs  │
  │  examiner  verifier registry (pure functions) → rulings[] + exhibits[] (call, params, hash, slot)    │
  │  watcher   accountSubscribe on every declared token account + 20 s getSignatures poll fallback       │
  │  notary    hourly Merkle root of changed rulings → Memo tx; material event → immediate Memo tx      │
  │  crier     notices: site feed JSON/RSS, X-ready text, Telegram (opt)                                 │
  │  log       every step → agent log entry {what, why, calls[], cost}                                   │
  └──────────────────────────────┬───────────────────────────────────────────────────────────────────────┘
                                 │ writes (generation-checked)
                         GCS bucket  sworn-<project>   public/ (read by site)   state/ (worker only)
                                 │ public HTTPS reads (Cache-Control 30 s)
  ┌──────────────────────────────▼───────────────────────────────────────────────────────────────────────┐
  │ WEB (Vercel Hobby, Next.js App Router): pages · /api/rerun (CG + RPC, capped) · /api/mcp ·          │
  │ /actions.json + /api/actions/* (Blinks) · /api/x402/* (stretch) · /api/health                        │
  └──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

One shared package (`packages/core`) holds claim types, verifiers, the `cg()` and `rpc()` clients and the store interface; the worker and the web's re-run route import the same verifier code, so a re-run in the browser and the agent's ruling can't drift.

### 3.2 Claim extraction (reader + guard)

- Model: the current GA **Gemini Flash** on Vertex AI (user-approved). Model id from env `GEMINI_MODEL`; confirm the id and price on day 1 (search results Dec 2 show Flash introductory pricing **$0.75 / $3.75 per 1M input/output tokens through Dec 31 2026, $1.50 / $7.50 from Jan 1 2027**; treat as unverified until the console shows it). Called from the VM with its service account (no keys). Thinking off/low for strict JSON.
- Input: filing markdown split by `### n.` sections (keeps citations exact). Output schema per claim: `{section, quote (verbatim, ≤ 300 chars), type (enum of 14), subject (wallet|mint|bucket|counterparty), values: {address?, amount?, unit?, percent?, date?, asOf?, cliffMonths?, vestMonths?, counterparty?}, commitment: state|forward}`.
- Guard (deterministic, unit-tested, shown on the ruling as "struck by guard"):
  1. `quote` must appear in the section after whitespace normalisation; else struck.
  2. Every number in `values` must appear in `quote` (digits, "1.4B", "4.43 trillion", "140.5mm" normalisers); else struck.
  3. Addresses: whitespace stripped inside table cells, trailing word letters trimmed only when the trimmed string is valid base58 that decodes to 32 bytes and appears on chain; the original spelling is kept and shown ("written in the filing as `…HXVJupiter`").
  4. **Omission sweep (L2):** regex every base58 32-byte string in the filing; any not covered by a claim becomes a `declared-address` claim marked "found by rules, missed by the model" (counted in the eval).
  5. Section-type coverage: wallet tables, allocation tables and authority sentences must yield at least one claim each when present; else a re-ask with that section only.
- Cost: filing 4–20k tokens + 3k prompt, ~6k output, two passes (extract, then re-ask on gaps) ≈ $0.05–0.10 per filing at intro prices. 25 filings + amendments + eval runs ≈ **$2–5/month**; ×2 from 2027. Daily cap in code: 50 extraction calls; budget alarm on the GCP project at $10.
- Eval (R1/R5): hand-label all claims for Jito, Jupiter, Raydium, Meteora, Metaplex (≈120 claims) before running the model; publish recall/precision of extraction, guard strikes, omissions caught, and the first run unedited. Control arm (N1): the same model, no tools, asked "is this claim true today?" for 40 claims; scored against Sworn's data-backed rulings. This is the "Coingecko data matters" proof.

### 3.3 Verdicts (code, not model)

| Verdict | Rule | Colour (§6) | Notice? |
|---|---|---|---|
| Holds | Live value within the claim type's tolerance (exact for authorities/addresses; 0.001% or 1 token for arithmetic; 2% for balance vs supply accounting; 5% for "about/~" claims; schedule band for vesting) | signature blue | no |
| Differs | Outside tolerance, no recorded event after the filing date explains it | redline | yes (explanation requested) |
| Breached | A forward commitment (lock until date, no transfers, buyback cadence) violated by an observed transaction after the filing date | redline, double rule | **material-event notice** |
| Changed since filing | True at the filing date per `/coins/{id}/history` or block at filing date, changed later by a recorded on-chain event | graphite | yes (informational) |
| Doesn't add up | The filing contradicts itself by exact arithmetic or dates | redline, dashed | yes (explanation requested) |
| Can't check | No machine source (no address given, off-chain fact) | exhibit yellow tab, no stamp | no; listed with the reason |

Every ruling stores: claim id, verdict, rule id + version, inputs (values + their exhibits), tolerance used, computed delta (tokens and USD via `/simple/price`), slot, timestamps, `rulingHash = sha256(canonical JSON)`.

### 3.4 Verifier schedule (catalogue; codes are form numbers, grouped by family)

| Code | Name | Inputs | Calls (exact) | Tolerance / logic |
|---|---|---|---|---|
| T-001 | Mint identity | mint | RPC `getAccountInfo(mint,{encoding:jsonParsed})`; CG `/onchain/networks/solana/tokens/{mint}/info` | owner is Token or Token-2022; CG `coingecko_coin_id` = filing asset |
| T-002 | Mint authority | mint, stated (null / holder) | same two | exact; two sources must agree, else "sources disagree" (shown) |
| T-003 | Freeze authority | same | same | exact |
| S-101 | Total/max supply | number, unit | RPC mint `supply`; CG `/coins/{id}` `total_supply`, `max_supply` | chain is truth; CG lag shown as a note |
| S-102 | Circulating supply as of date | number, asOf | CG `/coins/{id}` now; `/coins/{id}/history?date=dd-mm-yyyy` for asOf | 5% |
| S-103 | Burn statement | amount, date | RPC supply now vs claim; CG wallet transfers to burn/incinerator if given | 1% |
| S-104 | Supply at TGE / float | number, date | `/coins/{id}/history` at TGE date | 5% (CG history may start later: Can't check) |
| S-105 | Unlock schedule vs circulating | buckets, cliff, vest, TGE | CG circulating now | inside [after-cliff, from-TGE] band ± 2% |
| W-201 | Declared wallet holds the token | address, role | RPC `getTokenAccountsByOwner(addr,{mint})`; CG `/onchain/wallets/{addr}/balances?networks=solana` | exists + balance > 0 (or stated amount ± 5%) |
| W-202 | Declared wallet hasn't moved (lock/vesting) | address, until | watcher + CG `/onchain/networks/solana/wallets/{addr}/transfers?token={mint}&direction=out&from&to` (≤30-day windows) | any outflow before `until` = Breached |
| W-203 | Wallet = non-circulating accounting | address set | W-201 + CG `/coins/{id}` (total − circulating) | 2% |
| W-204 | Wallet sum ("Foundation holds ~X") | address set | W-201 × n | 5% |
| A-301 | Allocation sums | rows | none | Σ% = 100 ± 0.05; Σtokens = total ± 1; amount/total = % ± 0.05pp |
| A-302 | Stated arithmetic | expression in quote | none | exact to stated precision |
| A-303 | Date consistency | dates across sections | none | identical |
| V-401 | Vested amount as of date | grant, schedule, asOf | arithmetic; W-202 if a wallet given | schedule band |
| H-451 | Holder concentration claims | top-N %, count | CG `/onchain/networks/solana/tokens/{mint}/top_holders`, `/holders_chart` | 5% |
| M-501 | MM loan size | % of supply | arithmetic; W-201 if wallet given | Can't check without wallet |
| B-601 | Buyback commitment (rate) | % revenue | — | Can't check rate; direction via B-602 |
| B-602 | Buyback wallet accumulating | address | CG wallet transfers `direction=in`; CG `/onchain/networks/solana/tokens/{mint}/trades` filtered by `tx_from_address` | ≥1 buy in last 30 days when "ongoing" |
| B-603 | Buyback-and-burn trend | — | RPC supply series (daily snapshots we store) | supply non-increasing |
| G-701 | Multisig threshold | address, m-of-n | RPC `getAccountInfo` (Squads v4 multisig account decode) | exact; Can't check without address |
| X-801 | Countersigned by declared wallet | address, nonce | RPC `getSignaturesForAddress` on the wallet → memo `sworn:countersign:<filingId>:<nonce>` signed by it | exact |

Every verifier is a pure function `(claim, fetched) → ruling` with fixtures recorded from today's spike responses; fetchers are separate and cached by exact request (R2).

### 3.5 Scheduling

| Job | Cadence | Work |
|---|---|---|
| clerk.discover | daily 02:00 UTC | read 2 sitemaps; new slugs → fetch page (≥10 s spacing); `filing.id` or `filedDate` changed → new version → reader |
| examiner.full | daily 03:00 UTC + on new version | all claims of all filings |
| examiner.fast | hourly | T-002/3, S-101, W-201/203 for all tokens (one `/coins/markets?ids=…` batch for supply + price) |
| watcher | continuous | accountSubscribe on each declared token account (public wss; reconnect with backoff) + poll `getSignaturesForAddress(limit 5)` every 20 s per account as fallback |
| watcher.confirm | on any change | re-run W-201/W-202 for that wallet with CG transfers + RPC getTransaction; transition → notice |
| notary.batch | hourly (only if rulings changed) | Merkle root memo |
| heartbeat | every 60 s | `public/health.json` (last job times, CG credits used today, RPC lag, notary SOL) |

Material-event target: declared wallet tx → notice published **< 60 s** (expected 3–15 s: ws push ~1 s, confirm calls ~2 s, GCS write ~0.5 s, site poll 10 s on the notices page).

### 3.6 Why Solana RPC for the watcher and Coingecko for evidence

Coingecko has no wallet stream or webhooks; wallet transfers are a REST pull. Public RPC websocket gives push on token-account changes. So: RPC triggers, Coingecko and RPC both confirm, both appear as exhibits. If they disagree (indexing lag), the ruling shows "sources disagree, re-checking in 2 min" and the notice waits for agreement or for 10 min, then publishes with the RPC exhibit only and says so. Public RPC (`api.mainnet-beta.solana.com`) allows ~100 req/10 s per IP; 60 watched accounts at one poll per 20 s = 3 req/s. Optional Helius free key as `SOLANA_RPC_URL` if the public endpoint throttles (human task, optional).

### 3.7 Coingecko call budget (Analyst: 500 rpm, 500k credits/month shared by four entries; Sworn's share ≤ 60k)

| Use | Calls/day | Credits/month |
|---|---|---|
| examiner.fast: `/coins/markets?ids=<25 ids>` (supply + price, 1 call) | 24 | 720 |
| examiner.full: per token `/coins/{id}`, `supply_breakdown`, token info, `top_holders` = 4 × 25 | 100 | 3,000 |
| examiner.full: wallet balances, ~60 declared wallets | 60 | 1,800 |
| wallet transfers sweep every 2 h, 60 wallets | 720 | 21,600 |
| B-602 trades for 5 buyback tokens, 4×/day | 20 | 600 |
| watcher.confirm (events; demo breaches ≤ 40/day incl. cure) | ≤ 100 | ≤ 3,000 |
| history lookups (new filings, amendments) | ~5 | 150 |
| `/api/rerun` from visitors: cap 600/day global, 20/IP/day | ≤ 600 | ≤ 18,000 (realistic ~1,500) |
| **Total** | | **~31k expected, ≤ 49k ceiling** |

Gate in `cg()`: ≤ 4 in flight, ≥ 150 ms between starts (≤ 400 rpm worst case, normally < 30 rpm), exponential backoff on 429 with jitter, honour `Retry-After` up to 10 s then give up and serve stale. Cache keyed by exact URL (in-memory LRU on VM + GCS `state/cache/` for history calls, which never change). Credit counter persisted daily; at 80% of Sworn's monthly share the sweep drops to 6 h and re-runs serve cached exhibits (stated in the UI).

### 3.8 Attestation, notices, right of reply

- **Attestation = Solana mainnet Memo program** (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), signed by Sworn's notary key. Hourly: `sworn:v1:root:<merkleRoot>:<count>:<epochHour>` over the `rulingHash` of every ruling that changed; each ruling page shows its Merkle proof and a "verify in your browser" button (recompute hash → proof → memo tx fetched from RPC). Material event: one memo `sworn:v1:notice:<noticeId>:<rulingHash>` immediately.
- Cost (measured Dec 2): base fee 5,000 lamports/signature; median priority fee on the Memo program 0 µlamports/CU (we set 2,000 µlamports × 10k CU = 20 lamports). **≈ 0.000005 SOL ≈ $0.00036 per attestation** at $72.86/SOL. 24 roots/day + ~40 notices/day ≈ 0.0003 SOL/day ≈ 0.01 SOL/month.
- Tiny custom program rejected: deploy rent for a ~150–200 KB program is ~0.8–1.0 SOL (≈5,080 lamports/byte measured via `getMinimumBalanceForRentExemption`), for no verification gain over a signed memo plus published proofs.
- Notice channels: `public/notices.json` + RSS (`/notices/rss.xml`); X-ready text (≤ 270 chars, plain ASCII, tags `@coingecko_api @superteam`, link to the ruling; the user posts by hand); Telegram channel bot (optional, needs a bot token from the user); email digest skipped (not needed for judging).
- **Right of reply on Solana (Blink).** `/api/actions/reply/[noticeId]` returns a memo tx `sworn:reply:<noticeId>:<sha256(reply text)>` that must be **signed by the declared wallet** named in the notice (or executed by its Squads vault via a vault transaction; the Blink explains this for multisigs). The reply text is posted with it to `/api/reply` and stored; the worker accepts it only when the memo tx is confirmed with that signer. This makes the reply authenticated by the very wallet in question, which no email can do. Same mechanism powers **Countersign** (X-801): an issuer proves a declared wallet is theirs.
- "Follow this token" Blink (stretch): memo `sworn:follow:<mint>` signed by the follower; `/follow/<wallet>` lists notices for tokens that wallet follows; RSS per wallet.
- Real-issuer notices are hand-checked by us before they go public (checklist in `docs/limits`); the site says when a notice was "checked by hand" and by whom (a role, not a name).

### 3.9 MCP server and paid endpoint

- `/api/mcp` (Streamable HTTP via `mcp-handler`, CORS per J4): tools `list_filings({chain?})`, `get_ruling({mint|slug})`, `get_claim({claimId})`, `get_notices({since?, mint?})`, `check_wallet({address, mint})` (runs W-201 live, capped), `explain_verdict({claimId})` (returns the rule text and exhibits; no model). First text line of each result is the plain sentence; machine fields follow.
- `/api/x402/ruling/[mint]` (stretch, Day 11): HTTP 402 with x402 payment requirements, **$0.01 USDC on Solana** to Sworn's address, via a public x402 facilitator that supports Solana mainnet (choose on Day 11; if it needs an account, human task). Returns the ruling bundle + Merkle proof + memo tx. Free tier of the same data stays on `/api/rulings/[mint]` (rate-limited), so the paid route is for agents that want SLA-free, unthrottled bundles.
- Coingecko x402 as Sworn's own fallback (stretch): when monthly credits hit 95%, token-data reads go through `pro-api.coingecko.com/api/v3/x402/onchain/networks/solana/tokens/{address}` at $0.005 USDC paid from the notary wallet (needs ~$2 USDC).

### 3.10 Agent log ("what the agent did and why")

Each entry: time, actor (clerk/reader/guard/examiner/watcher/notary/crier), action, **reason** (rule id or trigger, e.g. "new filing version: filedDate 2026-06-18 → 2026-12-04"), inputs, calls (URL/method, status, ms, credits, response hash), outputs (claims/rulings changed), cost (credits, tokens, lamports). Stored as daily JSONL in `public/log/YYYY-MM-DD.jsonl`; the page renders it as a docket. The model's own text never appears as a reason; reasons are rule ids with their text.

### 3.11 Reliability rules (track lens: acts reliably on its own)

Each job wrapped separately (J5); one token's failure never stops the fleet. Store writes use GCS generation preconditions with retry (K6). Rulings never regress to "checking" on a failed run; a failed run is logged and the last good ruling stays with its age shown (H5). Clock words are banned from templates ("today"); every ruling names its slot and UTC time. `/api/health` and `public/health.json` show heartbeat age, credits used, notary SOL vs reserve (0.02 SOL), watcher connections; a notice bar on every page if the worker is stale > 5 min (J7). Daily snapshot of on-chain supplies for B-603 is the agent's own data and is labelled so.

---

## 4. Demonstration token (staged breach, labelled)

Purpose: real Breached transitions can't be summoned on demand; a judge must see the agent catch one live (G5).

- **Token:** Token-2022 mint with the metadata extension. Name "Sworn Demonstration Exhibit", symbol `EXHBT`, URI → `/demo/token.json` whose description starts "Demonstration token for Sworn's monitoring. Not an investment, no market, no value." Supply 1,000,000,000 (9 decimals), minted once to the treasury; **mint authority revoked, freeze authority null** after minting (so T-002/T-003 Holds are real). No pool, no trading (we do not create liquidity; avoids anyone buying it).
- **Wallets (keys in GCP Secret Manager, never in files):** Issuer treasury (600M), "Team vesting" wallet (250M; filing says "locked, no transfers before 2027-06-30"), "Market-maker loan" wallet (10M = 1%), "Exchange" wallet (receiver of the staged breach), notary (separate key, attests everything).
- **Filing:** `public/filings/sworn-demo/v1.md` in TTF B2 v2.0 shape (same sections as Jito's), with §7 allocation (sums correct), §8 vesting, §11 wallet table, §12 MM loan, §19 mint. Rendered with a permanent "Demonstration filing written by Sworn" ribbon; never mixed into register counts.
- **Breach:** "Stage the breach" button (and a CLI script) has the worker transfer 5,000,000 EXHBT from the team wallet to the exchange wallet. Watcher → W-202 Breached → notice + memo. "Cure" sends it back after 2 min (ruling returns to Holds, history kept). Global cap: one staging per 10 min, 40/day; a queue shows the next slot. Both transactions are by our own keys, so a judge never signs anything.
- Coingecko on the demo token: CG may not index an unpriced, poolless SPL token. Day-2 spike: mint, transfer, query CG wallet transfers/balances for it. If indexed → CG is an exhibit too. If not → the demo uses RPC exhibits and says "Coingecko does not index tokens without a market; real filings use both". (Option only if the user wants it: a ~0.1 SOL Meteora DAMM v2 pool to get indexed; it invites trading, so default is no.)
- **SOL cost (rent measured Dec 2: 0-byte 650,240 lamports; 82 B 1,066,800; 165 B 1,488,440; ≈5,080 lamports/byte):**

| Item | SOL |
|---|---|
| Token-2022 mint with metadata (~420 B) | 0.0028 |
| 4 associated token accounts (~170 B each) | 0.0061 |
| ~30 setup txs + revocations | 0.0002 |
| Staged breach + cure: 2 txs × 40/day × 14 days | 0.0056 |
| Attestations to Jan 31 (roots + notices) | 0.02 |
| Fee float on 5 wallets (rent-exempt minimum + headroom) | 0.05 |
| Reserve (health alarm threshold) | 0.06 |
| **Required total** | **≈ 0.15 SOL (≈ $10.93)** |
| Optional: Countersign/Reply Blink trials by us, x402 USDC float ($2) | +0.03 SOL + $2 USDC |

---

## 5. Business

**Why anyone pays.** TTF became the disclosure standard in 2026 (Transparency Alliance, 213+ filings by mid-Oct, 206 in today's sitemap), and every filing says Blockworks does not verify accuracy. Listing teams, funds and the issuers themselves now carry an unverified document. Sworn is the continuous auditor: like proof-of-reserves for disclosures. Today's spike alone found a declared foundation wallet empty for six months, a 300M-token burn not reflected in a filing, and allocation tables that don't sum, in 14 filings.

| Tier | Who | Price | What |
|---|---|---|---|
| Public register | Everyone | Free | All rulings, notices, RSS, X posts, MCP 100 calls/day |
| Analyst | Fund analyst, researcher | **$249/month** | Follow 50 tokens, Telegram/email alerts < 60 s, CSV export, API 50k calls/month, re-run any check |
| Desk | Exchange listing/compliance, funds | **$1,500/month** | Unlimited tokens, webhooks, audit trail export (rulings + proofs + memo tx), 3 seats, SLA on notice latency, pre-listing review of a new filing within 24 h |
| Issuer | Foundations / IR | **$750/month per token** | Countersign tooling, reply desk, embeddable "checked continuously by Sworn" record (shows live rulings, can't be bought clean), filing pre-check before submission to Blockworks |
| Agents | Other agents | **$0.01 per ruling bundle (x402, USDC on Solana)** | Signed bundle + proof, no key, no account |

Independence policy (published on /about): fees never change a ruling; issuer tiers can't hide or delay a notice; all rulings are public regardless of who pays; rule changes are versioned and re-applied to everyone.

**Unit economics.** Per monitored token per month: ~1,000–1,500 Coingecko credits (≈ $0.30 of a $129-list Analyst plan's 500k; verify current price on the pricing page), ≈ $0.10 of Gemini, ≈ 0.0005 SOL of attestations. Gross margin > 95% on Analyst/Desk.

**Go to market.**
1. Launch with every Solana filing ruled; publish one neutral "what the chain shows" thread per notable discrepancy, after the issuer was given 48 h to reply (user posts on X, tags @coingecko_api @superteam @blockworks_).
2. Pitch Blockworks: Sworn is the accuracy layer next to RapidFile's completeness check (licensing or embedded "checked" status on filing pages).
3. Pitch Coingecko: filings declare non-circulating wallets; Coingecko's `supply_breakdown.non_circulating_wallets` is empty for JTO/RAY/MET/JUP. Sworn can feed verified labels (data partnership).
4. Alliance exchanges' listing teams: Desk trial on their Solana listings.
5. Issuers: free Countersign, paid reply desk.

**Site pricing section** (on landing and /pricing): the tier table above as four "fee schedule" rows in the house style (§6), each with the one job it does, the price in tabular figures, and the action ("Follow 50 tokens", "Book a Desk trial", "Countersign your filing", "Read the x402 docs"). No fake checkout: buttons open a mailto or the docs.

---

## 6. Design system

### 6.1 Brief to self

Subject: the paperwork of sworn statements. Audience: compliance analysts who read documents for a living, plus judges who give it 90 seconds. Primary job: show a real filing and what the chain says about each sentence, with proof one click away. Territory (BRIEF): affidavits, exhibits, notarial seals, redlined filings with margin rulings. Must differ from our earlier entries: Exhibit (pleading-paper border), Tell ("Redacted": indigo + pink, Source Serif 4 / Schibsted Grotesk / DM Mono, redaction bars), Morgue/Keepsake/Tinderbox in this same hackathon.

### 6.2 Pass one (plan) and pass two (review against defaults)

| Axis | Pass-one idea | Review | Revised choice |
|---|---|---|---|
| Ground | Warm legal-pad cream with serif headings and a red stamp | Default #1 (cream + serif + terracotta-ish red). Any "legal" brief lands here. | **Blueback**: the powder-blue backing paper that legal documents are bound in. The page is the blueback; filings are white sheets on it. |
| Border/signature device | Pleading-paper line numbers down the left | Exhibit already used it (J1: never reuse a previous look) | **Exhibit tabs** on the sheet's right edge (index tabs lettered A, B, C: a true sequence) and a **blind embossed seal** (no ink, relief only). |
| Accent | One red for "false" | Default #2/#5 shape (one hot accent). A verdict system needs several meaningful inks. | Four inks with legal meaning: **signature blue** (originals are signed in blue to tell them from copies) = Holds; **redline crimson** (document-compare deletions) = Differs/Breached/Doesn't add up; **exhibit-sticker yellow** = Can't check (tab fill only); **graphite** (pencil note) = Changed since filing. |
| Type | Source Serif 4 body + mono labels | Tell's face; mono labels are default #5 | **Courier Prime** for the filing text only (sworn statements were typed), **Libre Franklin** for everything else (Franklin Gothic is the face of notices, forms and "FILED" stamps), tabular figures for numbers. No mono for labels. |
| Layout | Broadsheet columns of filings | Default #3 | One document at a time, a sheet with a real margin column; register as a docket (a ledger of entries), not columns. |
| Cards | Rounded cards for each filing in the register | Default #4 | Docket rows with a filing number, the issuer, and a strip of claim marks; no card grid, no grey blur shadows. |
| Labels | Eyebrow labels over sections | Default #5 | Section titles are plain sentence-case headings; the only all-caps text is the rubber stamp itself (a physical artefact, 6 words total in the system). |

### 6.3 Tokens

| Token | Light ("filed copy") | Dark ("microfiche") | Use |
|---|---|---|---|
| `--blueback` | `#C5D3E2` | `#0E1A29` | page ground |
| `--sheet` | `#FCFCFA` | `#16253A` | document sheets, panels |
| `--ink` | `#1A2233` (carbon-copy blue-black; text on sheets) | `#E3E8EF` | body text |
| `--signature` | `#1E3FAE` | `#8EA6FF` | Holds stamp, links, focus ring |
| `--redline` | `#B3142E` | `#FF7486` | Differs/Breached/Doesn't add up, strike + insert marks |
| `--sticker` | `#F2C230` | `#E6C449` | Can't check tab fill, demonstration ribbon (text on it is `--ink` light value) |
| support | `--graphite #5E6672 / #9AA3B0`, `--rule #8FA3BA / #2C3E57`, `--carbon #AEBFD2 / #22344B` (the copy sheet under the original) | | |

Contrast targets (check with a script on day 4): ink on sheet ≥ 12:1; signature on sheet ≥ 7:1; redline on sheet ≥ 6:1; graphite on sheet ≥ 4.5:1; dark values re-checked on `--sheet` dark. Colour is never the only carrier: each verdict has its own stamp word and rule style (solid, double, dashed, none).

### 6.4 Type

- **Libre Franklin** (Google Fonts, variable 100–900 + italic): UI, headings, margin rulings, numbers (`font-variant-numeric: tabular-nums lining-nums`). Weights used: 400, 500, 700, 800 (stamp only).
- **Courier Prime** (Google Fonts, 400/700 + italics): the filing text inside sheets, the jurat block, the claim quotes. Never for labels or numbers in the margin.
- Self-host both via `next/font/local` (Exhibit lesson: `next/font/google` fetch flaked in CI).
- Scale (minor third 1.2, base 17 px): 12.5 · 14 · 17 · 20 · 24 · 29 · 35. H1 35/40 desktop, 29/34 mobile (calm type). Body Franklin 17/26, measure ≤ 68ch. Filing Courier Prime 15.5/26 (mono reads large), measure ≤ 72ch. Margin rulings Franklin 14/20. Stamp Franklin 800, 13 px, letter-spacing 0.08em, uppercase.
- Fallback check: if Libre Franklin's `tnum` misbehaves in a browser, swap to Public Sans (also has tabular figures); decide on day 4.

### 6.5 Shape, depth, spacing

Spacing 4-px grid (4, 8, 12, 16, 24, 32, 48, 72). Sheet radius 2 px; stamp 3 px with a 2-px double border; tabs `0 6px 6px 0`; buttons 4 px. Depth only as paper: the original sheet sits on one carbon copy offset 6 px down-right in `--carbon`, hard edge, **no blur shadows anywhere**. Rules 1 px `--rule`. Stamp ink texture: an SVG turbulence mask at 12% opacity on the stamp only.

### 6.6 Layout concept

Left-aligned throughout (documents are left-aligned; nothing centred except the seal). Desktop: 12-col, 1240 px max; the sheet spans cols 1–8, the margin column cols 9–11, exhibit tabs hang off the sheet's right edge into the gutter. The register and docs use the same sheet-on-blueback frame so the product reads as one stack of paper.

Desktop landing, first screen (1440):

```
 blueback ─────────────────────────────────────────────────────────────────────────────────────
  Sworn     Register  Notices  Agent log  Docs  Pricing                         [Open the register]
 ───────────────────────────────────────────────────────────────────────────────────────────────
  Sworn checks what token issuers swear to.                       (H1 35px, Franklin 700)
  Issuers file disclosures. Nobody checks them against the chain.
  Sworn does, every hour, with Coingecko and Solana.              (17px)

  ┌────────────────────────────────────────────────────┐A┐   margin column
  │ In the matter of the Jito token (JTO)              │ │   ─────────────────────────────
  │ Token Transparency Filing, filed 18 June 2026      │B│   §7  ┌──────────────┐
  │ Ruling 0001, checked live                          │ │   ────│ DOESN'T ADD UP│ 827,857,143
  │                                                    │C│       └──────────────┘ of 1,000,000,000
  │ §7(b) Initial airdrop was 100,000,000 tokens. Jito │ │       listed; 172,142,857 unassigned
  │ Foundation received 250,000,000 tokens, the DAO ...│D│
  │ ══════════════════════════════════════════════     │ │   §11 ┌──────┐
  │ ~~~~~~~~~~~~~~~~~~~~~~                             │ │       └──────┘ tx 2doLj7…  Exhibit B
  │ §11 DAO Treasury Wallet 5eosr…mGTF  DAO            │ │   §11 ┌─────┐ 210,135,743.88 JTO
  │ ──────────────────────────                         │ │   ────│ HOLDS│ slot 476,508,413  Exh. C
  │ §19 jtojtome…f9mCL  Direct token issuance          │ │       └─────┘
  │ ...                                                │ │   ...
  │                                     ( blind seal ) │ │   Sealed on Solana  tx 4xQ…  verify
  └────────────────────────────────────────────────────┘ ┘
    └ carbon copy offset ┘
  [Open the register]   [Watch a breach get caught]          Data provided by Coingecko
                                                             On-chain data provided by GeckoTerminal
```

390-px mobile, first screen:

```
 ┌──────────────────────────────┐
 │ Sworn                  ☰     │  (44px tap)
 │ Sworn checks what token      │
 │ issuers swear to.            │  (29px)
 │ ┌──────────────────────────┐ │
 │ │ Jito token (JTO)         │ │
 │ │ Filing of 18 June 2026   │ │
 │ │ §11 Foundation Wallet    │ │
 │ │ HLkss…c8Fo               │ │
 │ │ ~~~~~~~~~~~~             │ │
 │ │ 17 Dec 2025   Exhibit B ▸│ │  (exhibit opens a bottom sheet)
 │ │ §11 DAO Treasury ...     │ │
 │ │ [HOLDS] 210.1M JTO       │ │
 │ │ + 4 more claims          │ │
 │ └──────────────────────────┘ │
 │ [ Open the register ]        │  primary action right after the visual
 │ Watch a breach get caught    │
 └──────────────────────────────┘
```

### 6.7 Signature moment in detail: "the filing checks itself"

1. **Load (0 ms):** the sheet renders immediately with the real Jito text (server-rendered from the stored filing; no layout shift). Claims are visible but un-ruled: their spans carry a faint `--rule` underline. Margin column shows empty ruling slots at fixed heights (skeletons equal to final size, A4).
2. **Live check (starts when the sheet is ≥ 70% visible, K7):** the client opens an SSE stream to `/api/hero` (server runs the 6 hero claims fresh: RPC + CG, cached 60 s so a judge burst costs ≤ 1 run/min). As each result arrives, in claim order:
   - the claim's underline draws left→right in the verdict's rule style (300 ms, ease-out): solid blue (Holds), redline strike-through plus a blue insertion caret showing the chain's value (Differs, the document-compare idiom), dashed redline (Doesn't add up);
   - a leader line runs from the claim's end to the margin (150 ms);
   - the stamp lands in the margin: scale 1.06 → 1.00 and ink opacity 0 → 0.92 over 120 ms, rotation fixed per claim (−2° to +2°, from the claim id hash, so it's stable between loads);
   - the exhibit tab with that letter slides 4 px out of the sheet edge and stays.
   - the numbers in the ruling count up only when they change between visits (A5), never on first view.
3. **Seal (after the last claim):** the blind seal embosses in the sheet's lower right: a radial light sweep across a relief SVG (once, 600 ms). Under it: "Sealed on Solana, 14:22:07 UTC" linking to the memo tx; a "Verify" button recomputes the hash in the browser.
4. **Interaction:** hover/focus a claim → its margin ruling and tab highlight together; click a ruling or tab → exhibit panel unfolds from the tab (desktop: overlays the margin; mobile: bottom sheet) showing the exact call (copyable URL or RPC JSON body), status, time, slot, response excerpt, response sha256, and "Re-run this check".
5. **Failure states:** a source that times out stamps "NOT CHECKED NOW" in graphite with the last good ruling and its age; the stream never leaves an empty slot. Reduced motion: all stamps placed at once, no sweep, seal static.
6. Which claims: J9 mint authority (Holds), J3 supply (Holds + note), J2 DAO treasury (Holds), J1 Foundation wallet (Differs), J5 allocation sum (Doesn't add up), J7 MM loans (Can't check, yellow tab). A truthful mix, not a hit piece.

### 6.8 Motion rules

One orchestrated sequence per page (the hero check on landing; the breach arrival on /demo). Everything else moves only in answer to a person: exhibit panel unfold (180 ms), docket row expand (150 ms), copy confirmation. No scroll-triggered section entrances, no hover lifts on rows, no parallax. Durations ≤ 300 ms except the seal (600 ms, once). `prefers-reduced-motion`: final states, no transforms. Background tabs: no animation frames; on return the sequence is shown finished (U9).

### 6.9 Docs: "The rules of the register"

Docs are styled as a practice manual bound in the same blueback, not a docs template:
- Left: a printed table of contents as a numbered rule list ("Rule 1 What a claim is", "Rule 2 How a claim is extracted", ... "Rule 9 Right of reply"); numbering is real (rules are cited by number from rulings: "ruled under Rule 4.2, W-201 v3").
- Body: one sheet per rule, Franklin text, Courier Prime only for quoted filing language; every rule has an "Applied in" strip listing live claims ruled under it (from the store).
- **Verifier schedule** page: each verifier as a "form" (code W-201, title, inputs, exact calls, tolerance, version history, fixture count, last 5 live runs with exhibits).
- **API/MCP** page: each endpoint as "Form of request / Form of response" with a live "Send" (calls our own API, not Coingecko), copyable curl, MCP config snippet.
- **Data sources** page: table of every Coingecko endpoint with exact path, plan, credits per call, cadence, last call time and status (from `health.json`), plus RPC methods; attribution text.
- **Limits** page: "What Sworn cannot swear to" (movements, not reasons; off-chain facts; multisig internals; indexing lag; tolerance choices; first-run eval misses).
- Mobile: the contents list becomes a top sheet; each rule is a full-width sheet.

### 6.10 States

Loading: sheet text first, ruling slots as same-size skeleton stamps. Empty register filter: "No filing matches. Clear the filter or add a filing URL." Error: one sentence + what to do ("Coingecko didn't answer in 8 s. Showing the ruling from 14:00 UTC. Re-run"). Success: confirmation with the proof link ("Re-run finished. Same result. Exhibit B updated, slot 476,512,004"). Worker stale: notice bar on every page.

### 6.11 Defaults avoided (and why Sworn's choices are its own)

1. Cream + serif + terracotta → blueback ground with white sheets (legal backing paper is blue).
2. Near-black + single acid accent → dark mode is a blue microfiche negative with four semantic inks.
3. Broadsheet hairline columns → one document with a margin, the way a reviewed filing actually looks.
4. SaaS card kit → docket rows and paper sheets; hard carbon-copy offset instead of blur shadows; radii vary by object (sheet 2, stamp 3, tab 6).
5. ALL-CAPS eyebrows → sentence-case headings; caps only inside rubber stamps.
6. "A · B · C" meta strings → captions in court-caption line form.
7. "WORD — fragment" labels → none; verdict words stand alone.
8. Monospace data labels → Courier Prime only for typed filing text; numbers in Franklin tabular figures.
9. "→" on every link → links are underlined in signature blue; arrows only on the exhibit tab's open/close glyph.
10. One highlighted word in the headline → the headline is plain; the highlighting happens to the filing's claims, where it carries information.
11. Pleading paper (our Exhibit) and redaction bars (our Tell) → exhibit tabs and blind seal.

---

## 7. Information architecture (top to footer)

Every page: header (wordmark, Register, Notices, Agent log, Docs, Pricing, Open the register), worker notice bar when stale, footer (sitemap, data attribution "Data provided by Coingecko" → coingecko.com/en/api and "On-chain data provided by GeckoTerminal", Solana notary address, build hash, changelog, independence policy, right of reply, GitHub, "Demonstration filing is labelled"). Scroll-to-top button on long pages.

| Page | Sections in order | Mobile |
|---|---|---|
| `/` Landing | 1 Hero: H1 + the live Jito sheet (§6.7) + two actions. 2 What Blockworks checks and what it doesn't (two quoted footers side by side: completeness vs accuracy). 3 Today's register in numbers (filings ruled, claims, Holds/Differs/..., notices this week; live from store). 4 Watch a breach get caught (demo sheet mini + "Stage the breach"; latency of the last 10 stagings, measured). 5 How the agent works (6-step docket: discover, read, guard, examine, watch, seal; each links to a real log entry). 6 Three real findings (Jito allocation sum, Marinade burn after filing, Raydium treasury Holds), each with its exhibit. 7 Model vs data (the control-arm table from the eval). 8 Coingecko and Solana at work (endpoint list with live call counts; memo tx feed). 9 Pricing (fee schedule rows). 10 Limits in plain words. 11 For agents (MCP config, x402). 12 Closing action. Footer. | Sheet shows 4 claims + "4 more"; actions right after; sections stack; numbers as 2-col grid |
| `/register` | Search + filters (verdict, issuer, filed date, TTF version, "has wallets"); docket: filing no., issuer, ticker, filed, version, claim strip (one mark per claim coloured by verdict), last checked, open notices; legend; how rulings are made (link to Rule 3); pending filings (discovered, not yet extracted); add a filing URL. | Rows become 2-line entries; filters in a sheet |
| `/filings/[slug]` Ruling | Court caption; summary line (n claims: x Holds...); the document with margin rulings + exhibit tabs (all sections, non-claim sections collapsed); claims not checkable list with reasons; struck by guard list; versions and redline between versions (insert/strike); notices for this filing; replies (with signer + tx); seal + Merkle proof; re-run all (capped); related token page. | Rulings inline under claims; exhibits bottom sheet; versions as a list |
| `/tokens/[mint]` | Token header (name, mint, CG id, price, supply chain vs CG); declared wallets map (each wallet: role, filing source, balance now, last movement, sparkline from our snapshots); authorities; holders (top_holders table, holders_chart); supply series + burns; filings for this token; notices; follow (Blink). | Wallets as stacked cards; charts full-width |
| `/notices` | Filter by type; feed (newest first): notice no., time, filing, claim, said vs shows, exhibits, memo tx, X-ready text with copy, reply status; RSS link; delivery latency stats. | Feed full-width; copy buttons 44 px |
| `/notices/[id]` | Notice sheet, exhibits, timeline (tx seen → confirmed → ruled → sealed → published, ms each), reply Blink, X text. | same, stacked |
| `/demo` | Demonstration filing (labelled ribbon) as a ruling page; "Stage the breach" with queue + cap reason; live timeline of the last staging; cure; what's real and what's staged; wallets and txs. | Button right after the sheet |
| `/agent` | Today's docket (filter by actor); each entry: time, actor, action, reason (rule text), calls, cost; daily cost totals (credits, tokens, lamports); last 7 days; worker health. | Entries collapse to 2 lines |
| `/docs` + `/docs/methodology`, `/docs/verifiers`, `/docs/verifiers/[code]`, `/docs/api`, `/docs/data-sources`, `/docs/limits`, `/docs/eval` | §6.9 | §6.9 |
| `/pricing` | Fee schedule (4 tiers), who pays and why, independence policy, unit costs, FAQ, contact. | Tiers stacked |
| `/about` | Why Sworn exists, independence policy, right of reply (how to reply by Blink or email), corrections log, who runs it (role), changelog. | stacked |
| `/reply/[noticeId]` | The notice, reply form (text), Blink/QR to sign from the declared wallet, Squads instructions, status. | stacked |
| API | `/api/rulings[/mint]`, `/api/notices`, `/api/rerun`, `/api/hero` (SSE), `/api/mcp`, `/actions.json`, `/api/actions/reply/[id]`, `/api/actions/countersign/[slug]`, `/api/x402/ruling/[mint]`, `/api/health`, `/notices/rss.xml`, `/opengraph-image` per page | — |

---

## 8. Tech

### 8.1 Stack and repo

```
sworn/                      (public repo RohanGlitched/sworn, pnpm workspaces, Node 22, TS strict)
  apps/web/                 Next.js (App Router), Tailwind v4 with the §6 tokens as CSS vars, next/font/local
  apps/worker/              jobs (clerk, reader, guard, examiner, watcher, notary, crier), esbuild → dist/worker.js
  packages/core/            types, verdict rules, verifiers (pure), tolerances, cg() client, rpc() client,
                            store interface (GCS impl + memory impl for tests), canonical JSON + sha256, merkle
  packages/extract/         Gemini prompts, JSON schema, guard (quote/number/address checks), omission sweep
  fixtures/                 recorded responses (from spikes/2026-12-02 and later), labelled claims for eval
  scripts/                  demo-token setup, stage-breach, cure, seed, eval, verify-attestation (CLI, exit code)
  docs/                     VERIFY.md (addresses, tx, reproduce), SECURITY.md (trust boundaries, attack table)
  .env.example              names only
```

Vitest for core/extract (verifier fixtures, guard traps from §1.2, a randomised property test for allocation sums and Merkle proofs); Playwright for E2E on the deployed URL at 1440 and 390.

### 8.2 Coingecko client (`packages/core/cg.ts`, server-only)

`import 'server-only'` in web; base `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. Gate (≤ 4 in flight, ≥ 150 ms spacing), backoff on 429/5xx (250 ms × 2^n + jitter, max 4 tries, honours `Retry-After` ≤ 10 s), 8 s timeout, cache by exact URL (TTL per endpoint: markets 60 s, coin 5 min, token info 10 min, top_holders 15 min, history ∞, transfers 2 min), credit counter, stale-on-error, error normalised to one sentence. Each response yields an **exhibit record** `{url (key-free), status, ms, at, sha256(body), excerpt}`. Fallback when the key is missing: keyless public API for `/coins/{id}` and `/simple/price`, GeckoTerminal public for token info (labelled "keyless mode").

### 8.3 Storage (GCS bucket in the user's GCP project)

| Path | Content | Writer | Reader |
|---|---|---|---|
| `public/filings/{slug}/{filingId}.md` + `meta.json` | filing versions | clerk | site |
| `public/claims/{filingId}.json` | extracted claims + guard results | reader/guard | site |
| `public/rulings/{filingId}.json` | current rulings + exhibits | examiner | site, MCP |
| `public/rulings/history/{filingId}/{ts}.json` | each change | examiner | site |
| `public/notices.json`, `public/notices/{id}.json` | notices | crier | site, RSS |
| `public/seals/{epochHour}.json` | Merkle root, leaves, memo tx | notary | site (verify) |
| `public/log/{date}.jsonl` | agent log | all | /agent |
| `public/snapshots/{mint}/{date}.json` | daily supply + wallet balances | examiner | charts |
| `public/health.json` | heartbeat | worker | all pages |
| `state/cache/…`, `state/cursors.json`, `state/credits.json`, `state/replies/…` | private | worker | worker |

Public objects: `allUsers:objectViewer` on `public/` only via a managed folder or two buckets (`sworn-public-*`, `sworn-state-*`; simpler, chosen). Site reads `https://storage.googleapis.com/sworn-public-…/…` with `Cache-Control: public, max-age=30`. Writes from the VM's service account, with one exception: reply text submitted on the site is written by Vercel into `state/replies/pending/` through keyless WIF (Routed pattern, N12, write-only role on that prefix); the worker validates the reply memo tx and publishes it. No Vercel Blob (N12).

### 8.4 Worker deployment

GCP e2-micro (free tier: us-central1/us-west1/us-east1, 30 GB standard disk) if the account's free instance is unused; else e2-small (~$13/month; ask). Debian 12, Node 22, systemd unit `sworn-worker.service` (Restart=always), logs to journald + GCS daily. Deploy: `pnpm -F worker build` → `gcloud compute scp dist/worker.js` (U7: never pipe into ssh stdin) → `systemctl restart`. Secrets from Secret Manager at boot via the VM's service account (Coingecko key, notary + demo keypairs, optional Telegram token). Vertex AI via ADC. A GitHub Action is not used for deploys (no secrets in CI); CI runs tests and `next build` only.

### 8.5 Env vars (names only; values never in files)

| Var | Where | Note |
|---|---|---|
| `COINGECKO_API_KEY` | Vercel (server), Secret Manager (worker) | Analyst key |
| `COINGECKO_BASE` | both | `https://pro-api.coingecko.com/api/v3` |
| `SOLANA_RPC_URL`, `SOLANA_WS_URL` | both | public mainnet default; optional Helius |
| `GCS_PUBLIC_BUCKET`, `GCS_STATE_BUCKET`, `GCP_PROJECT_ID` | both | |
| `GCP_WIF_AUDIENCE`, `GCP_SERVICE_ACCOUNT_EMAIL` | Vercel | keyless WIF for reply writes |
| `VERTEX_LOCATION`, `GEMINI_MODEL` | worker | e.g. `us-central1`, Flash id confirmed day 1 |
| `NOTARY_SECRET_NAME`, `DEMO_KEYS_SECRET_NAME` | worker | Secret Manager resource names |
| `NOTARY_PUBKEY`, `DEMO_MINT` | both (public) | |
| `RERUN_DAILY_CAP`, `RERUN_PER_IP_CAP`, `CG_MONTHLY_SHARE` | both | 600, 20, 60000 |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL` | worker (optional) | |
| `X402_PAY_TO`, `X402_FACILITATOR_URL` | Vercel (stretch) | |

### 8.6 Security notes (for SECURITY.md)

Keys only in Secret Manager / Vercel env; `.vercelignore` for `.env*` (U7). Re-run endpoint: same-origin check + per-IP (X-Forwarded-For) and global caps (L10, K5). MCP `check_wallet` capped like re-run. Reply endpoint accepts text only with a pending nonce; publication requires the confirmed memo signed by the declared wallet. Staged breach uses only demo keys, amounts capped in code, mint fixed. The model never sees keys or can trigger transactions; it only returns claims JSON validated by schema.

---

## 9. README, video, judge checklist

### 9.1 README plan (L9, H7)

1. Cover banner (1800×1000, blueback + a cropped live sheet with three stamps, headline "Sworn checks what token issuers swear to", chips: "14+ Solana filings", "Notices in under a minute", "Sealed on Solana mainnet", URL). 2. Badges (CI, tests, license). 3. Bold links: live app, a ruling (Jito), the demo breach, notary address on Explorer, docs. 4. Pitch paragraph led by a number ("Of 14 Solana filings, Sworn found N claims the chain contradicts"). 5. Try it in one minute (no install). 6. **How Coingecko API is used** (table: endpoint → verifier → why, with credit counts per month; attribution). 7. **How Solana is used** (declared-wallet reads, websocket watch, Memo attestations with tx links and cost, Countersign/Reply Blink, demo token mint + txs, x402). 8. How the agent works (mermaid of §3.1) and why the model never rules. 9. Verdicts table. 10. Eval results (first run, misses first, control arm). 11. Run locally (pnpm i, `.env.example`, `pnpm dev` with fixtures-only mode that needs no keys). 12. Address and tx table. 13. Limits. 14. What was built in the window (Dec 1–15). 15. Screens (2–4 captioned stills/GIFs). 16. License, attribution. GitHub About + topics set.

### 9.2 Demo video storyboard (≤ 3:00, 1080p, user voiceover, real recordings, licensed music bed, no TTS)

| Time | Shot | Words (gist) |
|---|---|---|
| 0:00–0:12 | Blockworks filing footer zoom: "reviews completeness only and does not verify..." | "Two hundred token issuers have sworn disclosures. Nobody checks them." |
| 0:12–0:40 | Landing: the Jito sheet checks itself live; stamps land; seal embosses | "Sworn reads the filing, pulls every checkable claim, and checks each against Coingecko and the Solana chain." |
| 0:40–1:05 | Click the Foundation wallet ruling → exhibit B: the exact Coingecko call and RPC tx; Explorer tab | "The declared foundation wallet has held zero JTO since December 2025. Every number links to the exact call." |
| 1:05–1:20 | Allocation sum: 827,857,143 of 1,000,000,000; redline | "And the filing's own table leaves 172 million tokens unassigned." |
| 1:20–1:55 | /demo: press "Stage the breach"; split screen: Explorer tx, notice arrives (timer on screen), memo seal | "Watch it catch an insider move. Demonstration token, our own wallets. Notice in N seconds, sealed on mainnet." |
| 1:55–2:15 | Agent log: today's docket, reasons, costs | "It runs on its own: discovers filings, re-checks hourly, logs why it did each thing and what it cost." |
| 2:15–2:30 | Eval / control: model alone vs Sworn | "Ask the model alone and it guesses. Sworn rules only on data." |
| 2:30–2:45 | Register + pricing + MCP snippet + reply Blink | "Exchanges and funds subscribe; issuers answer from their own wallet; agents query by MCP or pay per call." |
| 2:45–3:00 | Seal close-up, URL, "Data provided by Coingecko" | "Sworn. Checked against the chain." |

Record per M6/I4 (Playwright 1920×1080 scripted scenes + one live human click on "Stage the breach"), cut from frames (S10).

### 9.3 Judge-proof checklist

| Criterion | Proof a judge sees in ≤ 2 minutes | Done when |
|---|---|---|
| Usefulness | Named user (listing analyst), real findings on real filings, notices < 60 s, pricing with why they pay | 3 real findings live with exhibits; latency stat on /demo from ≥ 20 stagings |
| Coingecko data at work | 9+ distinct Pro endpoints load-bearing in verifiers; every ruling's exhibit shows the call; control arm shows model alone fails | Data-sources page shows live counts; README table; attribution near data |
| Execution | Live URL works with no wallet or signup; README runs in 2 minutes (fixtures mode); E2E green on deployed URL at 1440/390; no console errors | Playwright report committed; health green for 48 h |
| Solana integration | Mainnet memo seals verifiable in browser; declared-wallet RPC reads and websocket watch; reply/countersign Blink; demo token mint + txs on Explorer | VERIFY.md with every address and tx; CLI `verify-attestation` exits 0 |
| Design and demo | The signature sheet; calm everything else; 3-minute story above | Screenshots 1440/390 light+dark reviewed (lean pass), video ≤ 3:00 |
| Agents lens: acts reliably, grounded | Agent log with reasons; rulings by rule ids; guard strikes visible; heartbeat; first-run eval published | 72 h unattended run before submission with no gaps in log |
| Disqualifier guards | No keys in repo (secret scan), no fabricated results (every number reproducible), not a Builder Kit recipe (not a market agent, not a screener), demo labelled | Pre-submit audit by 3 cold judge agents (judge-agent loop) |

---

## 10. Build plan Dec 3 → Dec 15

| Day | Milestone | Risks / notes |
|---|---|---|
| Dec 3 | Repo, monorepo skeleton, `cg()` + `rpc()` clients with gate/cache/exhibits, store interface (memory + GCS), fixtures from today's spike; human tasks sent | GCP project choice |
| Dec 4 | Verifiers T/S/W/A families pure + tested on fixtures; verdict rules; Jito/Raydium/Marinade rulings reproduced from fixtures matching §1.3 | tolerance choices documented |
| Dec 5 | Extraction: schema, prompts, guard, omission sweep; hand-labelled ground truth for 5 filings (labels before first model run); first eval run saved unedited | Vertex quota/model id |
| Dec 6 | Worker on VM: clerk (sitemap → Solana filter → fetch), reader, examiner jobs, GCS writes, heartbeat, agent log; all Solana filings ingested | Blockworks rate limits (space 10 s) |
| Dec 7 | Demo token: keys in Secret Manager, mint, wallets, filing, revoke authorities; CG indexing spike for it; watcher (ws + poll), W-202, notices, memo notary (single + Merkle) | SOL funding must have landed |
| Dec 8 | Web: design tokens, fonts, sheet + margin + tabs components, ruling page from store; landing hero static | — |
| Dec 9 | Signature moment: `/api/hero` SSE, stamps, seal, exhibit panel, re-run; reduced-motion path; mobile inline rulings | animation jank; test 390 |
| Dec 10 | Register, token page, notices + RSS, /demo with stage/cure queue, agent log page | — |
| Dec 11 | Docs (rules, verifier forms, API/MCP, data sources, limits, eval), pricing, about; MCP server; Reply/Countersign Blinks; x402 if time | Blink unfurl needs Dialect registry for X (site works without) |
| Dec 12 | Hardening: all states, caps, health bar, error copy, OG images, 404, robots/sitemap; E2E on deployed URL; lean screenshot pass 1440/390 light/dark | — |
| Dec 13 | Judge-agent loop round 1 (domain judge = listing analyst, Coingecko judge, Solana judge, design judge, adversary); fix P0/P1; hand-check every public notice; right-of-reply emails drafted for the user | defamation wording |
| Dec 14 | README with cover, VERIFY.md, SECURITY.md; video recording + user voiceover; judge round 2 | VO time from the user |
| Dec 15 | Final deploy, Superteam Earn submission by the user before 20:00 IST; post-submit health watch | deadline 05:29 IST Dec 16 |

Riskiest assumptions (and fallbacks):
1. **Blockworks keeps serving filing pages to automated GETs.** Measured fine today; we cache every version to GCS on first read, so a later 429 costs only discovery. Fallback: manual "add filing" + browser fetch.
2. **Coingecko wallet/transfers endpoints index all declared wallets promptly.** Verified for JTO/RAY today (exact match with RPC). Lag on fresh txs unknown: watcher uses RPC; CG confirms within 10 min or the notice says RPC-only.
3. **Gemini Flash extracts table claims reliably** (split addresses, glued words). The regex/guard layer catches addresses regardless; the eval tells us the rest; publish misses.
4. **Defamation/legal exposure** from public "Differs" on real issuers. Neutral wording, hand-check, reply path, 48 h notice before X posts, corrections log.
5. **Public RPC websocket stability** on an e2-micro over 2 weeks. Poll fallback every 20 s; optional Helius key.
6. **Demo token indexing by Coingecko** (unknown). Fallback stated in UI.
7. **Free e2-micro availability** in the user's GCP account (other projects may hold it). Fallback e2-small ~$13/month with OK, or Cloud Run + Scheduler at 1-min cadence (latency ≤ 70 s; then the target becomes "about a minute").
8. **Analyst credit share** across four entries. Sworn's ceiling 49k/month with automatic degradation at 80%.

### Human tasks for the user (send on Dec 3, in one list)

1. **GCP:** say which project to use (or create `sworn-<suffix>`); confirm billing is linked; set a $10 budget alert. We then enable Vertex AI, Compute, Storage, Secret Manager, IAM Credentials APIs and create the VM, buckets and service accounts by CLI (or you run the script we provide if the session can't).
2. **Confirm the free e2-micro is unused** in that account, or OK e2-small (~$13/month).
3. **Fund SOL: 0.15 SOL** total to the notary address we generate on Dec 3 (we give you the public key; the worker splits it to the demo wallets). ≈ $10.93 at $72.86. Optional later: +0.03 SOL and $2 USDC for Blink trials and x402.
4. **Vercel:** OK a new project `sworn` on the Hobby account (spend cap already $1); a name such as `sworn-register.vercel.app` (check availability).
5. **GitHub:** OK a public repo `RohanGlitched/sworn` (we push with the stored PAT).
6. **X posts:** you post the build-in-public updates and the launch thread (we write the text, ASCII only, tagging @coingecko_api and @superteam).
8. Optional: Telegram bot token via BotFather for a notices channel; Helius free RPC key if public RPC throttles.
9. Optional (Day 11): an x402 facilitator account if the chosen Solana facilitator needs one.
10. Voiceover recording for the video (Dec 14) and the Superteam Earn submission (Dec 15).

---

## Appendix A. Coingecko endpoints used (exact)

| Endpoint | Plan | Verifiers | Tested Dec 2 |
|---|---|---|---|
| `/coins/{id}?localization=false&tickers=false&community_data=false&developer_data=false` | all paid | S-101, S-102, W-203, T-001 | 200 (JTO, RAY, JUP, MET, MNDE, MPLX) |
| `/coins/{id}/supply_breakdown` | Analyst+ | S-101, W-203 | 200 (JTO, RAY, MET, JUP) |
| `/coins/{id}/history?date=dd-mm-yyyy` | all | S-102, S-104, "Changed since filing" | Day 4 |
| `/coins/markets?vs_currency=usd&ids=…` | all | examiner.fast | Day 3 |
| `/simple/price?ids=…&vs_currencies=usd` | all | USD size of deltas | 200 (SOL $72.86) |
| `/onchain/networks/solana/tokens/{mint}/info` | paid | T-001..003, H-451 | 200 (13 mints; authorities match RPC) |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Analyst+ | H-451, W-201 cross-check | 200 (JTO) |
| `/onchain/networks/solana/tokens/{mint}/holders_chart?days=30` | Analyst+ | H-451, token page | 200 (JTO) |
| `/onchain/wallets/{address}/balances?networks=solana` | Analyst+ | W-201, W-204 | 200 (JTO DAO, RAY treasury; equal to RPC) |
| `/onchain/networks/solana/wallets/{address}/transfers?token=&from=&to=&direction=` | Analyst+ | W-202, B-602, "Changed since filing" | 200 (Jito Foundation tx found) |
| `/onchain/networks/solana/tokens/{mint}/trades` | Analyst+ | B-602 | 200 (JTO, 300 trades with `tx_from_address`) |
| WebSocket OnchainSimpleTokenPrice (G1) | paid | live price on token pages (stretch) | not tested |
| `/x402/onchain/networks/solana/tokens/{address}` | x402 | budget fallback (stretch) | not tested |

Solana RPC methods: `getAccountInfo` (jsonParsed mints, Squads accounts), `getTokenAccountsByOwner`, `getSignaturesForAddress`, `getTransaction`, `getMinimumBalanceForRentExemption`, `getRecentPrioritizationFees`, `accountSubscribe` (ws), `sendTransaction` (memos, demo token).

## Appendix B. Evidence index

- `filings/*.md`: 14 filings, text as published, with source header.
- `spikes/2026-12-02/cg.py` (Coingecko caller, reads key from `../.env.local`, never prints it), `rpc.py` (mints + balances), `hist.py` (token-account history), `responses/*.json` (31 Coingecko responses; key-free; JTO trades omitted for size).
- Web sources: Jito token docs (jito.network/docs/governance/the-jito-governance-token-jto), Marinade MIP-14 burn (docs.marinade.finance/the-mnde-token; forum.marinade.finance/t/mip-14-burn-5-50-of-mnde-total-supply/1909), Coingecko docs (docs.coingecko.com/reference/wallet-token-transfers, /wallet-token-balances, /websocket, /ai-integration/x402), Vertex AI pricing page (cloud.google.com/vertex-ai/generative-ai/pricing; figure unconfirmed).
