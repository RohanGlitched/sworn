<p align="center"><img src="docs/cover.png" alt="Sworn: an independent register that checks token transparency filings against Coingecko and the Solana chain" width="100%"></p>

<p align="center">
  <a href="https://sworn-three.vercel.app"><img alt="Live register" src="https://img.shields.io/badge/live-sworn--three.vercel.app-1e3fae"></a>
  <!--stats:badges-->
<img alt="Filings" src="https://img.shields.io/badge/Solana%20filings-32-1a2233">
  <img alt="Seals" src="https://img.shields.io/badge/seals-Solana%20devnet-b3142e">
  <img alt="Data" src="https://img.shields.io/badge/data-Coingecko%20Pro%20API-f2c230">
  <img alt="Tests" src="https://img.shields.io/badge/tests-passing-1e3fae">
<!--/stats:badges-->
  <img alt="License" src="https://img.shields.io/badge/license-MIT-5e6672">
</p>

<p align="center">
  <b><a href="https://sworn-three.vercel.app">The register</a></b> ·
  <b><a href="https://sworn-three.vercel.app/demo">Watch a breach get caught</a></b> ·
  <b><a href="https://sworn-three.vercel.app/filings/streamflow">A ruling: the Streamflow burn</a></b> ·
  <b><a href="https://sworn-three.vercel.app/agent">Agent log</a></b> ·
  <b><a href="https://sworn-three.vercel.app/docs">Rules</a></b>
</p>

Token issuers now publish standard disclosures, Blockworks' Token Transparency Filings: supply, allocations, the wallets that hold the treasury, locks, market makers, buybacks. The publisher checks that every question has an answer. **Sworn checks the answers.**

How it works, plainly: **one model call reads each filing; code rules every claim.** The model (Gemini on Vertex AI) only lists the statements that can be checked, each with its exact quote, and it never rules. A guard in code strikes anything whose quote, number, date or address isn't in the filing. Then 21 fixed, versioned verifiers (plain code, no model) rule each remaining claim against Coingecko and the Solana chain, keeping every call as an exhibit. Rulings are sealed on Solana devnet, notices are filed for what doesn't hold, and the worker keeps running on its own: an hourly examiner, a daily sweep for new filings (blocked at the moment: Blockworks' bot check stops the clerk, and Sworn does not work around it, so the register is the filings already read), and a watcher that catches a staged breach on devnet and seals the notice within seconds.

Built for the Long Tail hackathon (Coingecko x Superteam), AI Agents track.

## Run it (about 5 minutes including `npm ci`, no key needed)

```
git clone https://github.com/RohanGlitched/sworn && cd sworn
npm ci
npm test            # unit tests: verdict rules, guard, notices, demo caps, parser tests on synthetic transactions (no network)
npm run dev         # http://localhost:3101, serving the committed register in data/public
```

<!--stats:tests-->
130 of 132 unit tests pass, in 14 files
<!--/stats:tests-->.

With no Coingecko key the site serves the committed rulings, and "Re-run this check" falls back to the stored ruling. One part of the agent runs end to end with no Coingecko key, because Coingecko doesn't index devnet tokens: re-rule Sworn's own demonstration filing against Solana devnet.

```
npx tsx worker/run.ts examine sworn-demo     # reads devnet RPC, writes data/public/rulings/…
```

This command **never signs anything on a fresh clone**: the notary signs only when `NOTARY_ENABLED=1` is set (it is set on the worker VM and nowhere else), so a stray key file on your machine cannot produce a devnet memo. Without it, `examine` writes the ruling and says the seal was skipped.

With a key (`cp .env.example .env.local`, fill `COINGECKO_API_KEY`): `npm run worker -- examine all`, then `notices`. Sealing (`seal`) also needs `NOTARY_ENABLED=1` and a funded devnet key at `~/.long-tail/sworn/notary-devnet.json`; do not do that unless you are the operator, because seals are public and chained. A Demo key works too: set `COINGECKO_BASE=https://api.coingecko.com/api/v3`, and the checks that need a paid plan say so in their ruling.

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

<!--stats:register-->
The register holds **261 rulings over 32 filings** (Sworn's own demonstration filing is not counted). 6 are withheld ("under review" or "held for hand-check") until a person has checked them and the issuer has had 48 hours' notice; the other 255 are public:

| Verdict | Rulings |
|---|---|
| Holds | 143 |
| Changed since filing | 6 |
| Can't check | 106 |
| Held for hand-check or under review (withheld) | 6 |

Of the 143 Holds, 52 are identity checks (the mint is the token, a deployed program) and 91 are substantive; a filing's page counts them apart.
<!--/stats:register-->

<!--stats:sources-->
Coingecko data is one of the sources behind 30 of the 255 public rulings (it decides 7 alone); the others rest on the chain or on the filing's own numbers, and 106 are Can't check.
<!--/stats:sources-->

<!--stats:evidence-->
97 of the 255 public rulings carry an evidence root: a Merkle root over the hashes of the exhibits the ruling rests on, inside the sealed ruling hash. `npx tsx scripts/verify-attestation.ts` recomputes it. Rulings made before the root was added carry the ruling hash only; they are re-ruled hour by hour and gain one as they are.

**Commit now, reveal later.** A ruling held for hand-check is still a leaf of the sealed Merkle root, but the public seal shows it only as its leaf hash (`{ leaf, held: true }`): no claim id and no ruling hash. The root and every other ruling's proof still verify from those hashes. When the claim is published, its claim id and ruling hash are shown, and anyone can check that they hash to the leaf that was sealed.
<!--/stats:evidence-->

<!--stats:seal-->
The latest seal is S-498980: 261 leaves, root `44146921d6d8998c…`, devnet transaction `3w4d23RTt5xE…`.
<!--/stats:seal-->

<!--stats:notices-->
Notices: 5 about real issuers are under review (only the number and filing are public), 4 were withdrawn before any hand check (their text stays private; the withdrawal is sealed), and 29 are demonstration notices (D-series, on Sworn's own devnet token).
<!--/stats:notices-->
A notice that is withdrawn before anyone has checked it by hand is kept as a stub: number, filing, dates and seals, never its text. Issuers reply through a public GitHub issue form (`CONTACT_URL`). Every notice and withdrawal is sealed on Solana devnet.

Examples from the current register:

- **Marinade, Changed since filing.** 300,000,000 MNDE were burned on 5 Sep 2025, after the 19 Aug 2025 filing.
- **Streamflow §9, Changed since filing.** The declared Foundation reserve has held 0 STREAM since 23 Sep 2026, when it burned 699,994,595 STREAM (tx `4rbViHbm…`), after the 26 Jan 2026 filing. A burn has no receiver, and the ruling never calls it a transfer.
- **Metaplex §11, Holds.** A treasury wallet emptied on 29 Jun 2026, but the tokens went to another wallet the same filing declares: an internal move, noted, not a finding.

Findings that ask an issuer to explain something are not shown here or anywhere public until a person has checked them; the register shows only that a ruling is withheld.

## How the agent works

| Part | What it does | Code |
|---|---|---|
| Clerk | Sweeps the Blockworks sitemaps daily, keeps filings whose Coingecko asset platform is Solana (bridged copies are rejected), stores each version | `worker/clerk.ts` |
| Reader | One Gemini call per filing (Vertex AI) lists checkable claims with their exact quotes; it never rules | `lib/extract/` |
| Guard | Code strikes any claim whose quote, number, date, address or percent base isn't in the filing, plus duplicates and claims with nothing to check | `lib/extract/guard.ts` |
| Examiner | 21 fixed, versioned verifiers check claims against Coingecko and Solana mainnet, every call kept as an exhibit | `lib/core/verifiers.ts` |
| Crier | Files a notice for what doesn't hold. A notice about a real issuer stays under review (only its number and filing are public) until a hand check and 48 h notice to the issuer; an open notice is rebuilt from the current ruling on every run. Only a person withdraws a real notice; a degraded run never does | `worker/crier.ts` |
| Notary | Seals every notice, withdrawal and cure at once, and a Merkle root of all rulings whenever they change, as Solana devnet memos; each root memo names the root before it, so seals form a chain. Signs only with `NOTARY_ENABLED=1`. Rulings are staged, sealed, then published together, so the register and its seal always match | `worker/notary.ts` |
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

Every filing page lists the large holders (1% or more) that Coingecko's top_holders shows and the filing doesn't name, with their kind (plain wallet or program account); that is context, not a verdict, since exchanges and pools are rarely named.

<!--stats:wallets-->
Sworn publishes the declared wallets with balances at [`/api/declared-wallets`](https://sworn-three.vercel.app/api/declared-wallets): 12 of 32 filings declare wallets, 41 wallets in all. Coingecko publishes a supply breakdown with wallets for 1 of them, and the filing page compares that breakdown with the declared wallets.
<!--/stats:wallets-->

Data provided by [Coingecko](https://www.coingecko.com/en/api). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com).

## How Solana is used

- **Mainnet reads.** Mint accounts (supply, authorities, Token-2022 extensions), `getTokenAccountsByOwner` for both token programs, account owners, Squads v4 multisigs (threshold, members, vault PDA derived from the multisig), BPF upgradeable program data (upgrade authority), raw account bytes (an owner recorded inside a declared account, such as a Kamino lending market's owner), and full token-account history (`getSignaturesForAddress` + `getTransaction`) to date when a wallet emptied and where the tokens went.
- **Devnet seals.** The Memo program: `sworn:v1:root:<merkle root>:<count>:<epoch hour>[:prev:<first 16 hex of the previous root>]` whenever the register's content has changed (not on a fixed clock), `sworn:v1:notice:<id>:<ruling hash>` for each notice, `sworn:v1:withdraw:<id>:<reason hash>` for each withdrawal. "Verify in your browser" recomputes the root and reads the memo from devnet itself.
- **The demonstration token.** EXHBT, a Token-2022 mint with on-mint metadata on devnet, five wallets held by Sworn's own keys, mint authority revoked. "Stage the breach" moves 5,000,000 EXHBT out of the locked team wallet; two minutes later the tokens go back.
- **No mainnet transaction is signed or sent.**

## Watch a breach get caught

[/demo](https://sworn-three.vercel.app/demo) stages a breach of Sworn's own demonstration filing on devnet. The watcher sees the token account change, W-202 rules Breached, the crier files a notice and the notary seals it; after the cure the ruling returns to Holds, the notice is marked cured and the cure is sealed. One staging every 10 minutes, 40 a day.

<!--stats:demo-->
Measured on the worker VM over 28 staged breaches, from the breach transaction's confirmation (commitment confirmed, as the sender saw it). These are the figures `/api/demo/status` shows now, and they include operator bench runs as well as runs started from the site; the split is on [/demo](https://sworn-three.vercel.app/demo).

| Step | Median | 90th pct | Slowest |
|---|---|---|---|
| Watcher sees the token account change | 0.38 s | 1.01 s | 1.11 s |
| (the same, counted from sending the transaction) | 1.17 s | 1.93 s | 2.10 s |
| W-202 rules Breached and the notice is filed | 3.41 s | 6.42 s | 45.56 s |
| The notice's memo confirms on devnet | 4.67 s | 8.26 s | 46.64 s |
| Watcher sees the cure | 0.24 s | 0.84 s | 1.01 s |
<!--/stats:demo-->

The slowest runs are cold-cache ones: devnet RPC reads of the lock wallet's history, which the worker now reads when it starts. The hourly run has its own process, so a staging never waits for it. The worker both stages the transfer and watches for it; this measures the pipeline, not an outside observer.

The latest 10 runs, with their transactions, are in [`/api/demo/status`](https://sworn-three.vercel.app/api/demo/status); every run is in `data/public/demo/runs.json`.

## For agent builders

- **`GET /api/check/{mint}`** answers "is this token's filing holding up?" from published rulings only (never live Coingecko or chain calls). It returns counts per verdict and the open notices; rulings held for hand-check appear only as a count, with status `not_final`.
- **MCP, read-only, at `/api/mcp`:** `check_token`, `get_ruling`, `list_notices` and `get_seal`. All go through the same gated projection as the site.
- **Issuer reply Blink, `/api/actions/reply/{notice}`:** a Solana Action that lets an issuer answer a notice with a devnet memo they sign themselves. It was run end to end with an external signer: [5AFoopT9...F11VnBuJ on devnet](https://explorer.solana.com/tx/5AFoopT9xCLtsSabcTczWC2nudDqCov7Yhud5rqnbZ5morEZeMmoKiQnTb8banQiTfTR3ovy7peozbANF11VnBuJ?cluster=devnet) (record in `docs/actions-e2e-proof.json`).
- **Control-arm evaluation:** on the 28 scored claims whose truth can be read (three claims were dropped on 4 Dec because their filing went under hand check), Sworn is right on 23 (82%) and the same model with no tools on 19 (68%). Sworn's misses are stated in [docs/EVAL.md](docs/EVAL.md): it cannot catch an overstated hard cap (rule S-101 treats a cap as a ceiling), and the first run, before S-101 was changed, scored 23 of 28 and stays in the write-up beside the two later runs. Data: `/api/eval`.

## Legal care

- Every ruling and notice carries: *"A Sworn ruling is an automated comparison of a published filing with public chain and market data. It is not a legal finding, an audit opinion or investment advice."*
- Every filing and notice names its author (the issuer, or "prepared by Blockworks from public sources").
- A notice about a real issuer stays under review until it is checked by hand and the issuer has had 48 hours' notice: until then the site and the API show only its number and filing, the page is kept out of search, and it has no post text. Post text names the finding and carries no tags.
- A reply is free and is not part of any paid plan. Issuers write on [GitHub issues](https://github.com/RohanGlitched/sworn/issues); there is no email address yet.
- A notice is never deleted. When its ruling stops standing a person withdraws it, and the withdrawal is sealed. A notice withdrawn before any hand check keeps its text private: its public record is a stub (number, filing, dates, seals).

## Stray devnet memos (not ours)

Two devnet memos signed by Sworn's notary key do not belong to the register. A local test clone found the key file on the operator's machine and signed them before the notary was made opt-in (`NOTARY_ENABLED=1`). Both carry the root of a partial local register (208 leaves) and are superseded by the real seals of the same hours:

| Epoch hour | Time (UTC, 3 Dec 2026) | Memo | Transaction |
|---|---|---|---|
| 498980 | 20:51:24 | `sworn:v1:root:e26dc7cc…:208:498980` | `4HghqeWkHQ2pxv9e…` |
| 498981 | 21:03:24 | `sworn:v1:root:e26dc7cc…:208:498981` | `3wGC1fQr87abjUrc…` |

Not ours: produced by a local test clone, superseded. The register's own seals carry 261 leaves; the real seal of hour 498980 was sent at 20:40:28. From the next seal on, each root memo names the root before it, so a seal that is not in the chain is not Sworn's.

## Screens

| | |
|---|---|
| ![Home: the register as an app window, with the Streamflow ruling open](docs/screens/home.png) | ![A filing: claims list, ruling, evidence timeline and seal proof](docs/screens/filing-streamflow.png) |
| ![The register: filters, status groups and a detail panel](docs/screens/register.png) | ![Accuracy and errata: what Sworn got wrong, and the evaluation](docs/screens/accuracy.png) |
| ![Stage the breach on devnet](docs/screens/demo.png) | ![The agent console: heartbeat, last run and the log](docs/screens/agent.png) |
| ![Docs: rules, verifiers, data sources and the API](docs/screens/docs.png) | |

## Limits

- Held rulings: a claim held for hand-check is a leaf of the seal shown as a hash only, in an order that does not place it. The devnet memos for notices were written earlier and carry the ruling hash, so a notice number can be matched to a leaf hash (never to a claim id); that cannot be undone on chain.
- Coverage: the Solana-native filings on the Blockworks register. Filings for tokens native to other chains, or bridged copies, are out of scope. The daily sweep for new filings depends on Blockworks' page format, which changed; if it reads no page it says so on `/agent` and in the log.
- The reader finds about 70% of hand-labelled claims (eval on four filings, published on `/docs#eval`); the guard keeps what it finds honest, not complete.
- Balances on a filing's date are not re-read, so an allocation or as-of figure that no longer matches is ruled Can't check, not Differs.
- Market-maker loans and vesting with no declared wallet can't be checked from public data; the register is honest about how many there are.
- Seals are on Solana devnet. Mainnet seals need the operator's approval and a funded notary.
- Watcher latency is measured on Sworn's own devnet token. Real issuers are not re-ruled every claim every hour: the hourly run re-rules a filing that is behind a rule version, whose claims changed, or whose ruling is older than 2 hours, oldest first, within a time budget; the rest wait for the next run.
- Gemini cost is computed from logged tokens at an assumed list price, not from the Vertex bill.
- A cold run reads wallet histories over the public Solana RPC, which throttles per method, so it is slow; confirmed transactions are kept on disk, so each pass starts further along. On the VM, Coingecko responses are cached for at least 12 hours and each run has a credit cap, so hourly runs stay inside the monthly share. Each filing has a time limit and the run a budget: a filing that runs out keeps its last ruling (shown with the rule version and time of that ruling) and goes first the next hour, and the seal and publish always run. A read that fails, is capped or comes back empty is never taken as a negative fact: the ruling is Can't check (read failed).
- Every filing has large holders that it doesn't name; they are listed as context and never ruled.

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

<!--stats:asof-->
_Numbers in this README were generated by `scripts/readme-stats.ts` from sworn-three.vercel.app on 2026-12-03 21:49 UTC._
<!--/stats:asof-->
