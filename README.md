<p align="center"><img src="docs/cover.png" alt="Sworn: an independent register that checks token transparency filings against Coingecko and the Solana chain" width="100%"></p>

<p align="center">
  <a href="https://sworn-three.vercel.app"><img alt="Live register" src="https://img.shields.io/badge/live-sworn--three.vercel.app-1e3fae"></a>
  <img alt="Filings" src="https://img.shields.io/badge/Solana%20filings-32-1a2233">
  <img alt="Seals" src="https://img.shields.io/badge/seals-Solana%20devnet-b3142e">
  <img alt="Data" src="https://img.shields.io/badge/data-Coingecko%20Pro%20API-f2c230">
  <img alt="Tests" src="https://img.shields.io/badge/tests-80%20passing-1e3fae">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-5e6672">
</p>

<p align="center">
  <b><a href="https://sworn-three.vercel.app">The register</a></b> ·
  <b><a href="https://sworn-three.vercel.app/demo">Watch a breach get caught</a></b> ·
  <b><a href="https://sworn-three.vercel.app/filings/jito">The Jito ruling</a></b> ·
  <b><a href="https://sworn-three.vercel.app/agent">Agent log</a></b> ·
  <b><a href="https://sworn-three.vercel.app/docs">Rules</a></b>
</p>

Token issuers now publish standard disclosures, Blockworks' Token Transparency Filings: supply, allocations, the wallets that hold the treasury, locks, market makers, buybacks. The publisher checks that every question has an answer. **Sworn checks the answers.** An agent reads each Solana filing, lists every statement that can be checked, and rules each one against Coingecko and the Solana chain, keeping every call as an exhibit. Rulings are sealed on Solana devnet, notices are filed for what doesn't hold, and the agent keeps running on its own: an hourly examiner, a daily sweep for new filings, and a watcher that catches a staged breach on devnet and seals the notice within seconds.

Built for the Long Tail hackathon (Coingecko x Superteam), AI Agents track.

## Run it in two minutes (no key needed)

```
git clone https://github.com/RohanGlitched/sworn && cd sworn
npm ci
npm test            # 80 unit tests: verdict rules, guard, notices, demo caps, real-transaction fixtures (no network)
npm run dev         # http://localhost:3101, serving the committed register in data/public
```

With no Coingecko key the site serves the committed rulings, and "Re-run this check" falls back to the stored ruling. One part of the agent runs end to end with no key at all, because Coingecko doesn't index devnet tokens: re-rule Sworn's own demonstration filing against Solana devnet.

```
npx tsx worker/run.ts examine sworn-demo     # reads devnet RPC, writes data/public/rulings/…
```

With a key (`cp .env.example .env.local`, fill `COINGECKO_API_KEY`): `npm run worker -- examine all`, then `notices`, then `seal` (devnet memo; needs a funded devnet key at `~/.long-tail/sworn/notary-devnet.json`). A Demo key works too: set `COINGECKO_BASE=https://api.coingecko.com/api/v3`, and the checks that need a paid plan say so in their ruling.

## What a ruling looks like

Each claim the reader finds in a filing is ruled with one of six verdicts:

| Verdict | When |
|---|---|
| **Holds** | The chain or Coingecko shows what the filing says. Identity checks (the mint is the token) are counted apart. |
| **Differs** | The data shows something else as of the filing date. |
| **Breached** | A forward commitment (a lock, a schedule) was broken after filing. |
| **Changed since filing** | It was true when filed and the chain moved since (a burn, a wallet emptied). |
| **Doesn't add up** | The filing's own numbers or words contradict each other. |
| **Can't check** | Nothing public settles it, and the ruling says what would. An address whose stated role nothing on chain records is counted here, never with Holds. |

The register now holds **272 rulings over 32 filings**. Seven of them ask the issuer to explain something, so they are shown as "under review" until a hand check and 48 hours' notice to the issuer; the other 265 are public:

| Verdict | Rulings |
|---|---|
| Holds | 157 (identity checks, such as the mint or a deployed program, are counted apart on each filing) |
| Changed since filing | 6 |
| Can't check | 102, among them addresses whose stated role nothing on chain records |
| Under review (withheld) | 7 |

Coingecko data decides a share of these rulings (W-201 wallet balances that must agree with the chain, S-102 circulating supply, C-102, B-601, W-203 and S-104); the rest on the chain or on the filing's own numbers. Each ruling carries an evidence root: a Merkle root over the hashes of its exhibits, inside the sealed ruling hash, and `npx tsx scripts/verify-attestation.ts` recomputes it from the exhibits.

Notices: every notice about a real issuer is under review (only its number and filing are public), 3 are withdrawn with reasons, plus the demonstration notices (D-series). Issuers reply through a public GitHub issue form (`CONTACT_URL`). Every notice, withdrawal and cure is sealed on Solana devnet.

Examples from the current register:

- **Marinade, Changed since filing.** 300,000,000 MNDE were burned on 5 Sep 2025, after the 19 Aug 2025 filing.
- **Streamflow §9, Changed since filing.** The declared Foundation reserve has held 0 STREAM since 23 Sep 2026, when it burned 699,994,595 STREAM (tx `4rbViHbm…`), after the 26 Jan 2026 filing. A burn has no receiver, and the ruling never calls it a transfer.
- **Metaplex §11, Holds.** A treasury wallet emptied on 29 Jun 2026, but the tokens went to another wallet the same filing declares: an internal move, noted, not a finding.

## How the agent works

| Part | What it does | Code |
|---|---|---|
| Clerk | Sweeps the Blockworks sitemaps daily, keeps filings whose Coingecko asset platform is Solana (bridged copies are rejected), stores each version | `worker/clerk.ts` |
| Reader | Gemini on Vertex AI lists checkable claims with their exact quotes; it never rules | `lib/extract/` |
| Guard | Code strikes any claim whose quote, number, date, address or percent base isn't in the filing, plus duplicates and claims with nothing to check | `lib/extract/guard.ts` |
| Examiner | 21 fixed, versioned verifiers check claims against Coingecko and Solana mainnet, every call kept as an exhibit | `lib/core/verifiers.ts` |
| Crier | Files a notice for what doesn't hold. A notice about a real issuer stays under review (only its number and filing are public) until a hand check and 48 h notice to the issuer; an open notice is rebuilt from the current ruling on every run | `worker/crier.ts` |
| Notary | Seals every notice, withdrawal and cure at once, and a Merkle root of all rulings whenever they change, as Solana devnet memos. Rulings are staged, sealed, then published together, so the register and its seal always match | `worker/notary.ts` |
| Watcher | Follows the demonstration lock on devnet (account subscription plus a 20 s poll with backoff), and on mainnet the 53 token accounts held by 25 of the 41 wallets real filings declare (read-only, one getMultipleAccounts call every 2 minutes); re-rules a claim when its wallet changes | `worker/watcher.ts`, `worker/mainwatch.ts` |
| Scheduler | One service on a small VM: the hourly run at :05 UTC in its own process, so a staged breach never waits for it; a queue for the daily sweep, the watchers and demo requests; a heartbeat every minute; its last runs survive a restart | `worker/daemon.ts`, `deploy/vm/` |

Every job is logged with its trigger (schedule, watcher, a request from the site, or a manual run), every call it made, and what it cost: [/agent](https://sworn-three.vercel.app/agent).

## How the Coingecko API is used

Coingecko decides rulings, not only prices. All calls are server-side through a gate (4 in flight, 150 ms apart, backoff on 429/5xx), cached per endpoint family, and counted against a monthly share.

| Endpoint | Decides |
|---|---|
| `/onchain/networks/solana/wallets/{address}/transfers` (token, direction, from/to in windows of 30 days or less up to today, cursor pagination, a page budget per window under a global ceiling) | W-202 locks: any outflow since filing is a breach; a capped walk that found nothing is Can't check. W-201: how much left each declared wallet since the filing, in USD, with "in N of M windows read" when capped |
| `/onchain/networks/solana/wallets/{address}/trades` (token, from/to within 30 days, cursor) | B-601 buybacks: the trades the declared buyback wallet itself made in the token over the last 30 days, with its transfers in over the same days. A walk the page budget stopped is never read as quiet |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Large holders (1% or more) the filing doesn't name, with kind (plain wallet vs program account) |
| `/coins/{id}/supply_breakdown` | Declared wallets vs the non-circulating wallets Coingecko lists |
| `/onchain/wallets/{address}/balances` | W-201: a wallet Holds only when Coingecko's balance agrees with the chain within 1% |
| `/coins/{id}` | Total and circulating supply (S-101, S-102, W-203), the asset platform in the clerk's sweep |
| `/coins/{id}/history` | Supply at launch (S-104) |
| `/coins/list?include_platform=true` | The clerk's sweep: Blockworks asset slug to Solana mint |
| `/simple/price` | USD sizes of every gap |

Every filing page lists the large holders (1% or more) that Coingecko's top_holders shows and the filing doesn't name, with their kind (plain wallet or program account); that is context, not a verdict, since exchanges and pools are rarely named. For the 12 tokens where Coingecko publishes a supply breakdown, the page compares its non-circulating wallets with the declared ones. Sworn publishes the declared wallets with balances at [`/api/declared-wallets`](https://sworn-three.vercel.app/api/declared-wallets): the 12 of 32 filings that declare wallets, 41 wallets in all, so they can be supplied to data providers.

Data provided by [Coingecko](https://www.coingecko.com/en/api). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com).

## How Solana is used

- **Mainnet reads.** Mint accounts (supply, authorities, Token-2022 extensions), `getTokenAccountsByOwner` for both token programs, account owners, Squads v4 multisigs (threshold, members, vault PDA derived from the multisig), BPF upgradeable program data (upgrade authority), raw account bytes (an owner recorded inside a declared account, such as a Kamino lending market's owner), and full token-account history (`getSignaturesForAddress` + `getTransaction`) to date when a wallet emptied and where the tokens went.
- **Devnet seals.** The Memo program: `sworn:v1:root:<merkle root>:<count>:<epoch hour>` every hour, `sworn:v1:notice:<id>:<ruling hash>` for each notice, `sworn:v1:withdraw:<id>:<reason hash>` for each withdrawal. "Verify in your browser" recomputes the root and reads the memo from devnet itself.
- **The demonstration token.** EXHBT, a Token-2022 mint with on-mint metadata on devnet, five wallets held by Sworn's own keys, mint authority revoked. "Stage the breach" moves 5,000,000 EXHBT out of the locked team wallet; two minutes later the tokens go back.
- **No mainnet transaction is signed or sent.**

## Watch a breach get caught

[/demo](https://sworn-three.vercel.app/demo) stages a breach of Sworn's own demonstration filing on devnet. The watcher sees the token account change, W-202 rules Breached, the crier files a notice and the notary seals it; after the cure the ruling returns to Holds, the notice is marked cured and the cure is sealed. One staging every 10 minutes, 40 a day.

Measured on the worker VM (`longtail-workers`, e2-small in us-central1) over 23 staged breaches on 2 Dec 2026 (a 20-run bench plus 3 live runs from the site), from the breach transaction's confirmation (commitment confirmed, as the sender saw it). These are the figures `/api/demo/status` and `/demo` showed at 17:05 UTC; both update after every run:

| Step | Median | 90th pct | Slowest |
|---|---|---|---|
| Watcher sees the token account change | 0.37 s | 0.60 s | 0.64 s |
| (the same, counted from sending the transaction) | 1.15 s | 1.53 s | 1.56 s |
| W-202 rules Breached and the notice is filed | 3.40 s | 5.23 s | 45.56 s |
| The notice's memo confirms on devnet | 4.59 s | 6.42 s | 46.64 s |
| Watcher sees the cure | 0.24 s | 0.30 s | 0.40 s |

The slowest run was the first live one, on a cold cache: 43 s of devnet RPC reads of the lock wallet's history, which the worker now reads when it starts. The hourly run now has its own process, so a staging also never waits for it.

The latest 10 runs, with their transactions, are in [`/api/demo/status`](https://sworn-three.vercel.app/api/demo/status); every run is in `data/public/demo/runs.json`.

## Legal care

- Every ruling and notice carries: *"A Sworn ruling is an automated comparison of a published filing with public chain and market data. It is not a legal finding, an audit opinion or investment advice."*
- Every filing and notice names its author (the issuer, or "prepared by Blockworks from public sources").
- A notice about a real issuer stays under review until it is checked by hand and the issuer has had 48 hours' notice: until then the site and the API show only its number and filing, the page is kept out of search, and it has no post text. Post text names the finding and carries no tags.
- A reply is free and is not part of any paid plan. Issuers write on [GitHub issues](https://github.com/RohanGlitched/sworn/issues); there is no email address yet.

## Screens

| | |
|---|---|
| ![Home: the register as an app window, with the Streamflow ruling open](docs/screens/home.png) | ![A filing: claims list, ruling, evidence timeline and seal proof](docs/screens/filing-streamflow.png) |
| ![The register: filters, status groups and a detail panel](docs/screens/register.png) | ![Notices: under review, withdrawn with the reason, demonstration](docs/screens/notices.png) |
| ![Stage the breach on devnet](docs/screens/demo.png) | ![The agent console: heartbeat, last run and the log](docs/screens/agent.png) |
| ![Docs: rules, verifiers, data sources and the API](docs/screens/docs.png) | |

## Limits

- Coverage: the Solana-native filings on the Blockworks register (32 of 205 filings in the sitemaps). Filings for tokens native to other chains, or bridged copies, are out of scope.
- The reader finds about 70% of hand-labelled claims (eval on four filings, published on `/docs#eval`); the guard keeps what it finds honest, not complete.
- Balances on a filing's date are not re-read, so an allocation or as-of figure that no longer matches is ruled Can't check, not Differs.
- Market-maker loans and vesting with no declared wallet can't be checked from public data; the register is honest about how many there are.
- Seals are on Solana devnet. Mainnet seals need the operator's approval and a funded notary.
- Watcher latency is measured on Sworn's own devnet token. Real issuers are re-ruled hourly.
- Gemini cost is computed from logged tokens at an assumed list price, not from the Vertex bill.
- A cold run reads wallet histories over the public Solana RPC, which throttles per method, so it is slow; confirmed transactions are kept on disk, so each pass starts further along. On the VM, Coingecko responses are cached for at least 12 hours and each run has a credit cap, so hourly runs stay inside the monthly share. Each filing has a 5 minute limit and the filings together a 33 minute budget: a filing that runs out keeps its last ruling and goes last the next hour, and the seal and publish always run.
- Every filing has large holders that it doesn't name (204 across the 32, mostly exchanges and pools); they are listed as context and never ruled.

## Layout

```
app/            Next.js pages and API routes (register, filings, notices, demo, agent, docs)
components/     the ruled document, exhibits, seal, notices, demo panel
lib/core/       verifiers, fetchers, Coingecko client, RPC, store (local files or keyless GCS)
lib/extract/    reader prompt and the guard
worker/         clerk, reader, examiner, crier, notary, watcher, demo, daemon
filings/        the saved filings, registry, hand claims, issuer-docs context, withdrawals
deploy/vm/      systemd unit and the VM deploy script
tests/          vitest
```

MIT licence.
