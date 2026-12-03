<!--
Source: https://blockworks.com/token-transparency/filing/drift-protocol
Fetched: 2026-12-02 (IST), via HTTPS GET of the public filing page; text is the page's own "markdownDownload" export (e06eab20-08e9-4f43-9071-86eb7b7f6665.md).
Filing id: e06eab20-08e9-4f43-9071-86eb7b7f6665 | framework B1 | TTF v1.1 | filed 2026-10-19 | status current | Partial - 6 gaps | source Blockworks
Blockworks asset slug (matches Coingecko coin id where noted in SPEC): drift-protocol
Saved for research only. Text is the issuer's filing as published by Blockworks; not edited.
-->

# Token Transparency Filing — Drift

- Filing: e06eab20-08e9-4f43-9071-86eb7b7f6665
- Filing type: B1
- TTF version: 1.1
- Filed: 2026-10-19
- Source: blockworks-compiled

## Project & Team

### 1. Description of Project

Instructions: Provide a concise narrative that clearly states each of (a)–(e) below.
- (a) Problem the project solves — The problem the project is solving.
- (b) Operational priorities — Provide a high-level description of how the project expects to support ongoing development and operations over time.
- (c) High-level project overview — How the project works at a high level.
- (d) Primary token functions — The primary functions of the token (e.g. gov participation).
- (e) Control surface reliance — If any, briefly describe the anticipated or possible evolution of the protocol's governance/control model.

#### (a) Problem the project solves

Velocity Exchange, formerly Drift Protocol, is a decentralized exchange on Solana that lets users trade perpetual futures and spot assets and lend and borrow from onchain accounts without a custodian. It launched as Drift on Solana in late 2021 after a $3.8 million seed round and was built to offer exchange-grade derivatives trading with onchain settlement. After an April 1, 2026 exploit drained about $295.7 million from Drift, the exchange was rebuilt and rebranded as Velocity Exchange, with the rebrand announced on July 1, 2026 and open access restored after the whitelist was removed on September 21, 2026. The governance token keeps the DRIFT name, and the Drift DAO, Drift Foundation and Drift Labs keep their names, so this filing refers to them as such.

(Source: [CoinDesk, Drift Raises $3.8M](https://www.coindesk.com/business/2021/10/26/solana-based-perpetual-swaps-dex-raises-38m), [Solana Compass, Drift Co-Founder Cindy Leow Steps Down](https://solanacompass.com/news/drift-co-founder-cindy-leow-steps-down-hands-rebuilt-velocity-exchange-to-new-team), [The Crypto Times, Drift Rebrands to Velocity](https://www.cryptotimes.io/2026/07/02/drift-rebrands-to-velocity-ahead-of-private-beta-launch/), [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now))

#### (b) Operational priorities

Development has been funded by venture rounds totalling $52.5 million and by protocol fees. DIP-9, put to a vote from December 24, 2025, proposed paying Drift Labs and associated contributors $1.5 million a month from protocol fees for two years, with a $9 million USDC payment for the first half of 2026. Since the exploit, the priority is recovery for affected users. Velocity routes 60% to 90% of its Net Protocol Revenue to the DFX recovery pool, and Tether committed up to $127.5 million, including a revenue-linked credit facility, with partners committing up to $20 million more.

(Source: [Drift Raises $25M in Series B](https://www.drift.trade/updates/drift-raises-25m-in-series-b-funding-led-by-multicoin), [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now))

#### (c) High-level project overview

Users deposit collateral into onchain accounts and trade perpetual futures and spot markets, with margin, liquidation and risk rules enforced by the exchange program. Fees are split between the Insurance Fund, the liquidity pool and protocol revenue. In the rebuilt Velocity Exchange, 15% of fees go to the Insurance Fund, 15% to the vAMM and 70% to Net Protocol Revenue. Velocity runs on a new program address with rotated keys, and Isolated Markets and Amplify were removed in the relaunch.

(Source: [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Recovery Plan for Affected Users](https://www.drift.trade/updates/recovery-plan-for-affected-users), [DIP-8 Update to Trading Fee Distribution](https://driftgov.discourse.group/t/dip-8-update-to-trading-fee-distribution/300))

#### (d) Primary token functions

DRIFT is the governance token of the Drift DAO. Holders vote on Drift Improvement Proposals on Realms at one token per vote, and a holder needs 20,000 DRIFT to submit a proposal. DRIFT was also used to pay ecosystem rewards, including the 2024 launch airdrop and the FUEL rewards program. Before the exploit, DRIFT could be staked in the Drift Safety Module, which gave stakers fee discounts and a role in voting, and the FUEL Claim & Stake option paid a bonus of up to 1,000 DRIFT to claimants who staked there. DRIFT carries no claim on protocol revenue. The Velocity Insurance Fund staking documentation covers stakes in market assets only and does not provide for DRIFT staking.

(Source: [Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token), [Drift Constitution](https://drift.foundation/docs), [FUEL Claim](https://www.drift.trade/updates/fuel-claim), [Insurance Fund Staking](https://docs.velocity.exchange/protocol/insurance-fund/insurance-fund-staking))

#### (e) Control surface reliance

Governance has three branches. The Realms DAO elects Security Council members, after the Foundation appointed the first Council under its Bylaws. The Security Council sets risk parameters and approves program upgrades and market listings, and a futarchy DAO run through MetaDAO funds grants. The April 2026 exploit came through takeover of the Security Council multisig, and Drift said it would introduce a new community-governed multisig with signers on dedicated signing devices. Velocity now uses cold, warm and hot admin key tiers, with warm changes behind a timelock. On September 30, 2026 the Drift Foundation said it is evaluating the best path forward for DRIFT, so the token's future role in governing Velocity is undecided as of 2026-10-12.

(Source: [Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token), [Drift Constitution](https://drift.foundation/docs), [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys), [Drift Foundation on X](https://x.com/DriftFDN/status/2105301927865237620))

### 2. Known Project Team

Instructions: For each existing entity: Labs/DevCo (e.g., Founder, CEO, CTO, COO), Foundation (e.g., President, Executive Director, CFO, COO), and DAO / onchain governance leadership (if applicable) list the: (a) full names, (b) official titles, (c) and prior experience of key team members. For any non-existent entity, explicitly mention it does not exist. External links may be included but they will not factor into the score.

| Full Name | Entity | Official Title | Prior Experience |
| --- | --- | --- | --- |
| Cindy Leow | Labs/DevCo | Co-founder of Drift, who stepped down from Velocity Exchange on September 29, 2026 ([Solana Compass](https://solanacompass.com/news/drift-co-founder-cindy-leow-steps-down-hands-rebuilt-velocity-exchange-to-new-team)) | Portfolio manager at 256 Capital from 2019 to 2021 and advisor at Softbank Korea from 2017 to 2018 ([IQ.wiki, Cindy Leow](https://iq.wiki/wiki/cindy-leow)) |
| David Lu | Labs/DevCo | Co-founder of Drift, continuing asset recovery and law enforcement work with the Foundation ([Solana Compass](https://solanacompass.com/news/drift-co-founder-cindy-leow-steps-down-hands-rebuilt-velocity-exchange-to-new-team)) | Co-founder of Textbook Ventures from 2016 to 2018 and managing partner at a hedge fund from 2018 to 2021 ([IQ.wiki, David Lu](https://iq.wiki/wiki/david-lu)) |
| Chris Heaney | Labs/DevCo | Co-founder of Drift ([Solana Compass](https://solanacompass.com/news/drift-co-founder-cindy-leow-steps-down-hands-rebuilt-velocity-exchange-to-new-team)) | Prior experience is not disclosed in the Drift and Velocity sources reviewed. |
| Noah Prince | Labs/DevCo | Head of Protocol ([Drift Recovery Update June 3, 2026](https://www.drift.trade/updates/drift-recovery-update-june-3-2026)) | Head of Protocol Engineering at Helium, where he led its migration to Solana ([Drift Recovery Update June 3, 2026](https://www.drift.trade/updates/drift-recovery-update-june-3-2026)) |
| Matt Shaw | Foundation | Independent Director of the Drift Foundation ([Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token)) | Prior experience is not disclosed by the Drift Foundation, and no public profile could be tied to this director with confidence ([Drift Constitution](https://drift.foundation/docs)). |
| Webslinger (firm) | Foundation | DAO Administrator of the Drift Foundation ([Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token)) | Webslinger is described as an advisory firm, and no individual at the firm is named ([Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token)). |
| Security Council members | DAO/Onchain Governance | Security Council of at least five members, established by the Foundation and appointed under the Bylaws, with tokenholders electing replacements ([Drift Constitution](https://drift.foundation/docs)) | The members of the Security Council are not publicly named in the Constitution, the governance forum or the incident updates ([Drift Constitution](https://drift.foundation/docs)). |
| Nick Almond | DAO/Onchain Governance | Delegate for Jito, one of eleven delegates proposed to receive 13 million DRIFT in delegated votes under DIP-7, alongside MetaDAO, Blockworks Advisory, Pine Analytics, Sanctum and others ([DIP-7](https://driftgov.discourse.group/t/dip-7-fund-the-drift-delegate-program-and-increase-quorum/296)) | Head of Governance at Jito, responsible for supporting Jito DAO ([DIP-7](https://driftgov.discourse.group/t/dip-7-fund-the-drift-delegate-program-and-increase-quorum/296)) |

### 3. DAO Structure

Instructions: Provide a structured description of the DAO's governance, powers, and economic rights. If a DAO does not exist, state so. Address the lettered items below. Even if there is no DAO, there must be an answer to (d).
- (a) IP ownership & control — State what IP the DAO owns or controls (e.g., codebases/repos, trademarks/brands). Note any license if relevant.
- (b) Contract/admin powers — List onchain or administrative authorities and limits: pause/upgrade roles (e.g., multisig pause), governance-executor authorities, and the method of authority for each (e.g., veto, majority, super-majority).
- (c) Locked-token rights (conditional) — If locking/staking for additional rights exists, explain the additional rights and what tokenholders can and cannot decide. If no locking mechanism exists, leave absent.
- (d) Value accrual & holder rights — If any, describe the current rights of tokenholders over revenue distribution and the treasury.
- (e) Dissolution authority — State who can dissolve/wind up the DAO and by what mechanism (e.g., onchain vote threshold, board resolution of a legal wrapper).

#### (a) IP ownership & control

The DAO does not own or control the codebase or brand. The Constitution contains no provision on intellectual property. The Velocity Exchange Terms of Use state that Lumen Collective Ltd, trading as Velocity Exchange, and its licensors own all rights in the Services, including the associated intellectual property. Velocity published its program code and the OtterSec audit on September 17, 2026, and code such as the airdrop distributor sits in the velocity-exchange GitHub organization, which is controlled by the Velocity team rather than the DAO.

(Source: [Drift Constitution](https://drift.foundation/docs), [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt), [Solana Compass, Drift Co-Founder Cindy Leow Steps Down](https://solanacompass.com/news/drift-co-founder-cindy-leow-steps-down-hands-rebuilt-velocity-exchange-to-new-team), [Velocity Distributor](https://github.com/velocity-exchange/distributor))

#### (b) Contract/admin powers

Tokenholders vote on Realms at one token per vote. A proposal needs 20,000 DRIFT to submit and passes when at least 2% of circulating supply votes yes and yes votes exceed no votes, after a 4-day voting period, a 2-day cooldown and a 2-day hold-up. DIP-7 proposed raising the Realms quorum from 3 million to 6 million DRIFT. The Security Council has at least five members appointed under the Foundation Bylaws, with tokenholders electing replacements, and a meeting quorum of three. It approves program upgrades, sets risk parameters and lists markets, and can take emergency actions that bypass a tokenholder vote. Foundation Directors can veto offchain actions that conflict with law or the Foundation's purpose. On March 26, 2026 the Security Council multisig was migrated to a 2-of-5 threshold with no timelock, which the attacker used on April 1, 2026. Velocity now uses cold, warm and hot admin keys and a pause-only key, and does not publish key custody or signing thresholds.

(Source: [Drift Constitution](https://drift.foundation/docs), [DIP-7](https://driftgov.discourse.group/t/dip-7-fund-the-drift-delegate-program-and-increase-quorum/296), [Chainalysis, Lessons From the Drift Hack](https://www.chainalysis.com/blog/lessons-from-the-drift-hack/), [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys))

#### (c) Locked-token rights (conditional)

DRIFT has no locking or vote-escrow mechanism that grants added governance rights. Voting power is one token per vote, and delegated tokens vote with the same weight as directly held tokens.

(Source: [Drift Constitution](https://drift.foundation/docs), [DIP-7](https://driftgov.discourse.group/t/dip-7-fund-the-drift-delegate-program-and-increase-quorum/296))

#### (d) Value accrual & holder rights

DRIFT holders have no right to receive protocol revenue. Governance can set fee splits through DIP-T proposals, and DIP-8 proposed sending 10% of trading fees to the Insurance Fund, 10% to the liquidity pool and 80% to collected protocol fees. On Velocity, 70% of fees become Net Protocol Revenue, and 60% to 90% of that is routed daily to the DFX recovery pool for exploit victims rather than to DRIFT holders. No DRIFT buyback has been adopted. DIP-8 anticipated that a later DIP-9 could discuss a buyback, and the November 2025 tokenomics update opened forum discussion on using excess protocol fees to acquire DRIFT. Before the exploit, DRIFT staked in the Drift Safety Module earned fee discounts.

(Source: [Drift Constitution](https://drift.foundation/docs), [DIP-8 Update to Trading Fee Distribution](https://driftgov.discourse.group/t/dip-8-update-to-trading-fee-distribution/300), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025), [FUEL Claim](https://www.drift.trade/updates/fuel-claim))

#### (e) Dissolution authority

The Constitution sets no process for dissolving the DAO or winding up the Drift Foundation. As a Cayman Islands foundation company, the Foundation would be wound up under its Bylaws and Cayman law, and the Bylaws are not published. No tokenholder vote threshold for dissolution is disclosed.

(Source: [Drift Constitution](https://drift.foundation/docs))

### 4. Primary Foundation

Instructions: For the Primary Foundation do the following independently. If an entity does not exist, state that explicitly. Items (a)–(f) apply only if that entity exists; state explicitly that the entity doesn't exist.

Definitions: The primary Foundation and DevCo can be explained as those entities which are directly involved in the issuance of the native token at launch.
- (a) Entity — Type and jurisdiction.
- (b) IP ownership & control — What IP the entity owns/controls (repos/code, trademarks/brand; license optional) and an explanation of any subsidiary entities.
- (c) Powers over DAO, treasury, protocol-controlled resources, and token administration — If any, describe the current powers over DAO governance, treasury actions, protocol-controlled resources (e.g. revenue), token administration, or reward parameters, and the method/threshold for each.
- (d) Powers over DevCo — Explain whether the foundation can exert direct or indirect influence over decision-making of the DevCo.
- (e) Contract/admin powers — Pause/upgrade/governance-executor authorities and the method/threshold for each (e.g., veto/majority/super-majority; "3/5 multisig").
- (f) Current economic arrangements and distribution policies — Describe any current governance-approved, contractual, or programmatic mechanisms, if any, by which protocol-controlled resources, treasury assets, fees, revenue, rewards, or token distributions may be directed to this entity, its equityholders, contributors, or other participants. If no such mechanism currently exists, state that explicitly. Do not discuss hypothetical future dividends, repurchases, or distributions unless formally adopted.

#### (a) Entity

The Primary Foundation is the Drift Foundation, a Cayman Islands foundation company with Directors, a Supervisor and an Administrator. Matt Shaw is the independent Director, and the advisory firm Webslinger is the DAO Administrator.

(Source: [Drift Constitution](https://drift.foundation/docs), [Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token))

#### (b) IP ownership & control

The Foundation does not disclose owning the code or the Drift or Velocity brands, and no subsidiary of the Foundation is disclosed. The Velocity Exchange Terms of Use name Lumen Collective Ltd as the owner of the Services and their intellectual property. The Foundation runs the drift.foundation site, which hosts the Constitution and the airdrop and FUEL claim portals.

(Source: [Drift Constitution](https://drift.foundation/docs), [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt), [FUEL Claim](https://www.drift.trade/updates/fuel-claim))

#### (c) Powers over DAO, treasury, protocol-controlled resources, and token administration

The Foundation's Directors approve offchain actions and can veto those that conflict with law or the Foundation's purpose. The Administrator reviews proposals for practicality and safety before they go to a vote. The Foundation posts DIPs, holds the Foundation token allocation, and under DIP-7 proposed delegating 13 million DRIFT of it to eleven delegates. DIP-10 proposed authorizing the Foundation to convert all remaining spot assets in the borrow and lend pool to stablecoins for the recovery pool, which held about 3.1 million USDT at the October 2026 launch of DFX claims. The DRIFT mint authority and freeze authority are both null, so no party can mint or freeze DRIFT.

(Source: [Drift Constitution](https://drift.foundation/docs), [DIP-7](https://driftgov.discourse.group/t/dip-7-fund-the-drift-delegate-program-and-increase-quorum/296), [DIP-10 Treatment of Remaining Asset in Borrow Lend](https://driftgov.discourse.group/t/dip-10-treatment-of-remaining-asset-in-borrow-lend/342), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Solscan, DRIFT Token](https://solscan.io/token/DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7))

#### (d) Powers over DevCo

The Foundation has no disclosed ownership of or board control over Drift Labs. Its influence is contractual and financial. DIP-9 describes the Foundation as a non-profit steward whose operating expenses Labs advances, and it proposed that the Foundation reimburse Labs from protocol fees, subject to Security Council adjustment and Labs publishing half-year financials.

(Source: [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316))

#### (e) Contract/admin powers

The Foundation does not hold a disclosed pause or upgrade key. Program upgrade approval sat with the Security Council multisig, which was set to a 2-of-5 threshold with no timelock on March 26, 2026. The Constitution lets the Security Council take emergency actions and lets Directors veto offchain actions. Velocity's admin keys are split into cold, warm and hot tiers with a pause-only key, and custody and thresholds are not published.

(Source: [Drift Constitution](https://drift.foundation/docs), [Chainalysis, Lessons From the Drift Hack](https://www.chainalysis.com/blog/lessons-from-the-drift-hack/), [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys))

#### (f) Current economic arrangements and distribution policies

The Constitution pays each Security Council member $1,000 a month in USDC or DRIFT. DIP-9 proposed that protocol fees reimburse $1.5 million a month to Drift Labs and associated contributors for two years. The Foundation manages the DFX recovery pool, which receives 60% to 90% of Velocity Net Protocol Revenue and Tether and partner contributions, and distributes it to DFX holders until claims close on January 1, 2028. No mechanism directs revenue to the Foundation's own members.

(Source: [Drift Constitution](https://drift.foundation/docs), [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions))

### 5. Primary Dev Co

Instructions: For the Primary DevCo do the following independently. If an entity does not exist, state that explicitly. Items (a)–(f) apply only if that entity exists; state explicitly that the entity doesn't exist.

Definitions: The primary Foundation and DevCo can be explained as those entities which are directly involved in the issuance of the native token at launch.
- (a) Entity — Type and jurisdiction.
- (b) IP ownership & control — What IP the entity owns/controls (repos/code, trademarks/brand; license optional) and an explanation of any subsidiary entities.
- (c) Powers over DAO, treasury, protocol-controlled resources, and token administration — If any, describe the current powers over DAO governance, treasury actions, protocol-controlled resources (e.g. revenue), token administration, or reward parameters, and the method/threshold for each.
- (d) Powers over Foundation — Explain whether the DevCo can exert direct or indirect influence over decision-making of the Foundation.
- (e) Contract/admin powers — Pause/upgrade/governance-executor authorities and the method/threshold for each (e.g., veto/majority/super-majority; "3/5 multisig").
- (f) Current economic arrangements and distribution policies — Describe any current governance-approved, contractual, or programmatic mechanisms, if any, by which protocol-controlled resources, treasury assets, fees, revenue, rewards, or token distributions may be directed to this entity, its equityholders, contributors, or other participants. If no such mechanism currently exists, state that explicitly. Do not discuss hypothetical future dividends, repurchases, or distributions unless formally adopted.

#### (a) Entity

The Primary DevCo is Drift Labs, the core contributor company that built Drift. Its legal entity type and jurisdiction are not disclosed in the Drift, Velocity or governance sources reviewed. The relaunched exchange is operated by Lumen Collective Ltd, trading as Velocity Exchange, under Terms of Use governed by the laws of the Republic of Panama with arbitration seated in Singapore. Lumen Collective's own place of incorporation is not stated.

(Source: [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316), [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt))

#### (b) IP ownership & control

Lumen Collective Ltd and its licensors own the Services and their intellectual property under the Velocity Terms of Use. The velocity-exchange GitHub organization holds the airdrop distributor program. Velocity published its program code with the final OtterSec audit on September 17, 2026, although the admin keys page still says the program will be open sourced once the post-fork audit report is final. No other subsidiary is disclosed.

(Source: [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt), [Velocity Audits](https://docs.velocity.exchange/protocol/risk-and-safety/audits), [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys), [Solana Compass, Drift Co-Founder Cindy Leow Steps Down](https://solanacompass.com/news/drift-co-founder-cindy-leow-steps-down-hands-rebuilt-velocity-exchange-to-new-team), [Velocity Distributor](https://github.com/velocity-exchange/distributor))

#### (c) Powers over DAO, treasury, protocol-controlled resources, and token administration

Drift Labs has no disclosed vote or veto in the DAO beyond any DRIFT its contributors hold. Its contributors hold tokens from the 25% Protocol Development allocation. Through the Velocity admin keys, the operator can change margin ratios, fee splits, oracle sources, pause states and market status.

(Source: [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025), [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys))

#### (d) Powers over Foundation

Drift Labs has no disclosed power to appoint Foundation Directors. DIP-9 states that Labs advances the Foundation's operating expenses, which gives Labs indirect influence over the Foundation's operations.

(Source: [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316))

#### (e) Contract/admin powers

Velocity uses a cold key for root changes such as replacing a market oracle, a warm key behind a timelock for routine changes, single-purpose hot keys, and a pause key with no timelock that can only add pauses. The page does not publish custody, multisig thresholds or timelock length.

(Source: [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys))

#### (f) Current economic arrangements and distribution policies

DIP-9 proposed $1.5 million a month from protocol fees to Drift Labs and associated contributors for two years, with a $9 million USDC payment for the first half of 2026. Velocity Net Protocol Revenue, 70% of fees, is first routed 60% to 90% to the DFX recovery pool. Drift Labs contributors receive DRIFT from the Protocol Development allocation, which is 50% unlocked as of November 2025.

(Source: [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025))

## Token Supply & Allocations

### 6. Initial Allocation

Instructions: Disclose launch and initial supply details in a single initial allocation schedule covering the token's launch.
- (a) Launch supply totals — The total number of tokens issued at launch, the total number of tokens locked at launch or the total number of tokens unlocked at launch.
- (b) Recipient categories & use of funds — The recipient categories with brief explanations as to how the category will use the tokens so an auditor can distinguish each bucket.
- (c) Initial price per token (if applicable) — The initial price per token at TGE. If the token launched via a liquidity bootstrapping mechanism, auction, or other price-discovery process rather than a fixed offering price, describe that mechanism and the final market set price instead. If no fixed price was set, state so.
- (d) Ticker / market symbol — The ticker/market symbol.
- (e) Total supply & supply regime — The total supply and whether the supply is fixed (if not explain inflation rate or deflation rate).
- (f) Initial vesting / release schedules — The initial vesting/release schedules (identify which categories/recipients are subject to vesting and the high-level timing logic).

#### (a) Launch supply totals

DRIFT launched on May 16, 2024 with a total supply of 1,000,000,000 tokens. The only tokens unlocked at launch were the airdrop tokens, made up of the 100,000,000 Launch Airdrop and a 20,000,000 bonus funded from the ecosystem allocation, for 120,000,000 in total. The remaining 880,000,000 were locked or held for release on a 5-year emission and vesting schedule.

(Source: [Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token), [Announcing the Details of the DRIFT Launch Airdrop](https://www.drift.trade/governance/announcing-the-details-of-the-drift-launch-airdrop), [Eligibility Criteria](https://www.drift.trade/governance/eligibility-criteria))

#### (b) Recipient categories & use of funds

- **Category**: Ecosystem Development and Trading Rewards
  - **Allocation**: 43%
  - **Tokens**: 430,000,000 DRIFT
  - **Use**: Ecosystem growth and trading rewards, including the FUEL program and the 20,000,000 DRIFT airdrop bonus
- **Category**: Launch Airdrop
  - **Allocation**: 10%
  - **Tokens**: 100,000,000 DRIFT
  - **Use**: Airdrop to existing Drift users based on platform activity, fully distributed in 2024
- **Category**: Protocol Development
  - **Allocation**: 25%
  - **Tokens**: 250,000,000 DRIFT
  - **Use**: Current and future core contributors and treasury funds earmarked for protocol development
- **Category**: Strategic Participants
  - **Allocation**: 22%
  - **Tokens**: 220,000,000 DRIFT
  - **Use**: Investors in the seed, Series A and Series B rounds who supported critical infrastructure

The airdrop announcement describes 120,000,000 tokens, or 12%, because it counts the 2% bonus drawn from the ecosystem bucket.

(Source: [Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token), [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025), [Eligibility Criteria](https://www.drift.trade/governance/eligibility-criteria))

#### (c) Initial price per token (if applicable)

No fixed price was set. DRIFT was distributed by airdrop and price was discovered on exchanges when trading opened on May 16, 2024, including KuCoin and Backpack. Prior rounds were equity-style raises with no disclosed per-token price. DRIFT traded at about $0.018 on 2026-10-12.

(Source: [KuCoin, DRIFT Listing](https://www.kucoin.com/announcement/en-drift-protocol-drift-gets-listed-on-kucoin-world-premiere), [Backpack Lists DRIFT](https://learn.backpack.exchange/blog/backpack-lists-drift-drift-protocol), [CoinGecko, Drift Protocol](https://www.coingecko.com/en/coins/drift-protocol))

#### (d) Ticker / market symbol

The ticker is DRIFT, an SPL token on Solana with mint address DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7.

(Source: [Solscan, DRIFT Token](https://solscan.io/token/DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7), [CoinGecko, Drift Protocol](https://www.coingecko.com/en/coins/drift-protocol))

#### (e) Total supply & supply regime

The supply is fixed at 1,000,000,000 DRIFT. The mint authority and freeze authority are null, so no new DRIFT can be minted, and the onchain supply was 999,998,338.08 DRIFT on 2026-10-12. Circulating supply was about 726,134,160 DRIFT as of 2026-10-12, against a circulating cap of 750,000,000 set in November 2025.

(Source: [Solscan, DRIFT Token](https://solscan.io/token/DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7), [CoinGecko, Drift Protocol](https://www.coingecko.com/en/coins/drift-protocol), [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025))

#### (f) Initial vesting / release schedules

- **Category**: Launch Airdrop
  - **Vesting or release logic**: Unlocked at claim, with a bonus that vested over 6 hours. Top Drifters with large allocations claimed part on day 1, with the remainder under a 3-month cliff and 9-month vest. Unclaimed tokens rolled into FUEL
  - **Circulating treatment**: No. Fully distributed in 2024 and counted as circulating.
- **Category**: Ecosystem Development and Trading Rewards
  - **Vesting or release logic**: Released through programs such as FUEL over the 5-year emission schedule
  - **Circulating treatment**: Conditional. Counted as circulating once distributed through a rewards program.
- **Category**: Protocol Development
  - **Vesting or release logic**: Core contributor tokens locked for 18 months, then vesting for 18 months, with 50% unlocked as of November 2025
  - **Circulating treatment**: Yes. Vesting is ongoing, and unlocked tokens are initially non-circulating until distributed.
- **Category**: Strategic Participants
  - **Vesting or release logic**: Seed fully unlocked, Series A past its 1-year cliff, and Series B unlocking linearly
  - **Circulating treatment**: Yes. Series B vesting is ongoing.

(Source: [Introducing the DRIFT Governance Token](https://www.drift.trade/governance/introducing-the-drift-governance-token), [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025), [Announcing the Details of the DRIFT Launch Airdrop](https://www.drift.trade/governance/announcing-the-details-of-the-drift-launch-airdrop), [Claims for the DRIFT Governance Token Are Now Live](https://www.drift.trade/governance/claims-for-the-drift-governance-token-are-now-live))

### 7. Airdrop Process

Instructions: Address each of the following sub-items based on the project's airdrop status. If a sub-item does not apply to the project's situation, state that explicitly.

- (a) Planned but not yet executed airdrop — If the project has planned but not yet airdropped, commit to publishing a recipient wallet list in a public channel and provide it to Blockworks quarterly until the initial TGE airdrop is fully completed. Additionally, generally state the possible target user segments (e.g., "stakers of X," "Aave users") and the allocation method (e.g., proportional to ve-balance or net position).
- (b) Executed airdrop — If the project has already airdropped, point to a per-address source such as CSV/TSV/JSON files, a Dune table, a full Merkle dump, GitHub repo files embedding per-address allocations, or RPC endpoints that expose claim/amount data; explorer links alone do not count. Additionally, clearly state covered user segments (e.g., "stakers of X," "Aave users") and the allocation method (e.g., proportional to ve-balance or net position).
- (c) No airdrop planned or conducted — If the project does not plan to conduct an airdrop for TGE and has never conducted one, state so plainly (e.g., "We have never conducted an airdrop to date and do not plan to execute one").

**Planned but not yet executed airdrop**

Not applicable. No new DRIFT airdrop is planned as of 2026-10-12, and both the Launch Airdrop and FUEL rewards have been distributed.

(Source: [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025))

**Executed airdrop**

The Launch Airdrop distributed 120,000,000 DRIFT, made up of the 100,000,000 Launch Airdrop allocation and a 20,000,000 bonus from the ecosystem allocation. About 150,000 wallets were eligible. The allocation was weighted 64% to OG points for trading volume, Insurance Fund staking, deposits, borrows and backstop liquidity, 30% to Trader Points, 5.5% to Early Drifters who used v1 and 0.5% to keepers. Each eligible user received an initial allocation plus a bonus that vested linearly over 6 hours, and claiming early forfeited the unvested bonus to the DAO. Top Drifters with large allocations claimed part on day 1, with the remainder under a 3-month cliff and 9-month vest. Claims ran from May 16, 2024 to August 16, 2024 at 6pm UTC through drift.foundation, and about 8.2 million unclaimed tokens were rolled into FUEL. The FUEL program then distributed 16.3% of the 430,000,000 DRIFT ecosystem allocation, about 70.1 million DRIFT, linearly by FUEL points with no tiers, to over 22,000 wallets with at least 20,000 FUEL. Claims above 150,000 DRIFT vest over 12 months with a 3-month cliff, and claimants who used Claim & Stake into the Drift Safety Module by July 13, 2025 earned a bonus of up to 1,000 DRIFT. Per-address allocations are held in the open-source merkle distributor program at E7HtfkEMhmn9uwL7EFNydcXBWy5WCYN1vFmKKjipEH1x, whose distributor and claim status accounts expose amounts through Solana RPC, and the distributor API returns each wallet's allocation by public key.

(Source: [Announcing the Details of the DRIFT Launch Airdrop](https://www.drift.trade/governance/announcing-the-details-of-the-drift-launch-airdrop), [Claims for the DRIFT Governance Token Are Now Live](https://www.drift.trade/governance/claims-for-the-drift-governance-token-are-now-live), [Eligibility Criteria](https://www.drift.trade/governance/eligibility-criteria), [Eligibility Criteria](https://www.drift.trade/governance/eligibility-criteria), [Updated FUEL Season 1 Claim](https://driftgov.discourse.group/t/updated-fuel-season-1-claim/159), [FUEL Claim](https://www.drift.trade/updates/fuel-claim), [Velocity Distributor](https://github.com/velocity-exchange/distributor))

**No airdrop planned or conducted**

Not applicable. Drift conducted the 2024 Launch Airdrop and the FUEL rewards distribution described above.

(Source: [Claims for the DRIFT Governance Token Are Now Live](https://www.drift.trade/governance/claims-for-the-drift-governance-token-are-now-live))

## Transactions & Market Structures

### 8. Market Maker Agreements & Deals

Instructions: Projects must disclose all material terms of market-making arrangements that affect token liquidity. If the project has no agreements or deals with market makers, state that explicitly; doing so earns full credit. For each market maker, include in a table:

- (a) **Market maker's name** — the market maker's name;
- (b) **Token allocation or loaned amount** — the token allocation or loaned amount as a percentage of total supply;
- (c) **Duration/term of agreement** — the duration/term of the agreement; and, where applicable,
- (d) **Name of agreement structure** — label the financial vehicle being used in the agreement (i.e. loan, option/call, retainer model) without describing trading strategy or expected outcomes.

If the project has no agreements or deals with market makers, state that explicitly; doing so earns full credit. If no native tokens were loaned or allocated to market makers, state that explicitly; cash/fiat retainers or fees are not required for this item.

- **Market Maker Name**: No DRIFT market-maker agreement is disclosed by Drift Labs, the Drift Foundation or Velocity Exchange ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)). Tether's recovery package includes a USDT market-making support facility through designated market makers, who are not named, and the package includes loans to market makers. The recovery plan describes this as Tether's $20 million market-making facility ([Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [Recovery Plan for Affected Users](https://www.drift.trade/updates/recovery-plan-for-affected-users)).
  - **Token Allocation Committed**: No DRIFT allocation or loan to a market maker is disclosed, and the Tether facility is denominated in USDT rather than DRIFT ([Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now)).
  - **Term Duration**: No term is disclosed for any DRIFT market-making arrangement or for the Tether USDT facility ([Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now)).
  - **Structure Name**: The Tether arrangement is described as a USDT market-making support facility, and no DRIFT structure such as a loan or call option is disclosed ([Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now)).

### 9. CEX / DEX Agreements & Deals

Instructions: Projects must disclose all material terms of centralized or decentralized exchange listings that affect token liquidity. For each listing, include in a table:

- (a) **Exchange name / DEX pool** — the exchange name (and, for DEX, the specific pool/pair);
- (b) **Token allocation for listing** — the token allocation supplied or committed for listing as a percentage of total supply;
- (c) **Term Duration** — the duration/term of any listing lockups, liquidity, or incentive programs; and, where applicable,
- (d) **Native-token listing fees** — whether any listing fees were paid in native tokens, with amounts (tokens or % of supply), recipients, and any vesting or lock terms tied to the partnership.

If the project has no agreements or deals with CEX or DEX, state that explicitly; doing so earns full credit; cash/fiat fee amounts are not required for this item.

- **Exchange Name**: KuCoin, DRIFT/USDT spot from 12pm UTC on May 16, 2024 ([KuCoin, DRIFT Listing](https://www.kucoin.com/announcement/en-drift-protocol-drift-gets-listed-on-kucoin-world-premiere))
  - **Token Allocation Committed**: No DRIFT allocation for the listing is disclosed by Drift or KuCoin ([KuCoin, DRIFT Listing](https://www.kucoin.com/announcement/en-drift-protocol-drift-gets-listed-on-kucoin-world-premiere)).
  - **Term Duration**: No listing lockup, liquidity or incentive term is disclosed ([KuCoin, DRIFT Listing](https://www.kucoin.com/announcement/en-drift-protocol-drift-gets-listed-on-kucoin-world-premiere)).
  - **Native Token Listing Fees**: No native-token listing fee is disclosed ([KuCoin, DRIFT Listing](https://www.kucoin.com/announcement/en-drift-protocol-drift-gets-listed-on-kucoin-world-premiere)).
- **Exchange Name**: Backpack, DRIFT/USDC spot from May 16, 2024 ([Backpack Lists DRIFT](https://learn.backpack.exchange/blog/backpack-lists-drift-drift-protocol))
  - **Token Allocation Committed**: No DRIFT allocation for the listing is disclosed ([Backpack Lists DRIFT](https://learn.backpack.exchange/blog/backpack-lists-drift-drift-protocol)).
  - **Term Duration**: No listing lockup, liquidity or incentive term is disclosed ([Backpack Lists DRIFT](https://learn.backpack.exchange/blog/backpack-lists-drift-drift-protocol)).
  - **Native Token Listing Fees**: No native-token listing fee is disclosed ([Backpack Lists DRIFT](https://learn.backpack.exchange/blog/backpack-lists-drift-drift-protocol)).
- **Exchange Name**: Coinbase, added to the listing roadmap with DRIFT-USD trading from May 17, 2024 if liquidity conditions were met ([CoinCarp, DRIFT Listing on Coinbase](https://www.coincarp.com/events/drift-protocol-new-listing-on-coinbase-pro/))
  - **Token Allocation Committed**: No DRIFT allocation for the listing is disclosed ([CoinCarp, DRIFT Listing on Coinbase](https://www.coincarp.com/events/drift-protocol-new-listing-on-coinbase-pro/)).
  - **Term Duration**: No listing lockup, liquidity or incentive term is disclosed ([CoinCarp, DRIFT Listing on Coinbase](https://www.coincarp.com/events/drift-protocol-new-listing-on-coinbase-pro/)).
  - **Native Token Listing Fees**: No native-token listing fee is disclosed ([CoinCarp, DRIFT Listing on Coinbase](https://www.coincarp.com/events/drift-protocol-new-listing-on-coinbase-pro/)).
- **Exchange Name**: Upbit, DRIFT spot pairs in KRW, BTC and USDT from November 8, 2024 ([CoinGape, DRIFT Upbit Listing](https://coingape.com/drift-price-skyrockets-100-to-hit-ath-on-major-listing/))
  - **Token Allocation Committed**: No DRIFT allocation for the listing is disclosed ([CoinGape, DRIFT Upbit Listing](https://coingape.com/drift-price-skyrockets-100-to-hit-ath-on-major-listing/)).
  - **Term Duration**: No listing lockup, liquidity or incentive term is disclosed ([CoinGape, DRIFT Upbit Listing](https://coingape.com/drift-price-skyrockets-100-to-hit-ath-on-major-listing/)).
  - **Native Token Listing Fees**: No native-token listing fee is disclosed ([CoinGape, DRIFT Upbit Listing](https://coingape.com/drift-price-skyrockets-100-to-hit-ath-on-major-listing/)).

## Financial Disclosures & Risks

### 10. Prior Token Sales & Fundraising

Instructions: Disclose all prior token sales by the Project — including fundraising rounds, any material OTC sales to investors, and any discounted market-maker sales. For each sale, provide:

- (a) Series Name
- (b) Early-Stage Investment Instrument used (i.e. SAFT, STAMP, SAFE, SAFE+Token Warrant, etc.)
- (c) Date of sale (at least month & year)
- (d) Number of tokens sold (or % of total supply)
- (e) Vesting schedule

If no prior sales occurred, state that explicitly (e.g., "No prior fundraising, OTC, or discounted MM sales have occurred.").

- **Series Name**: Seed, $3.8 million led by Multicoin Capital with Jump Capital and Alameda Research ([CoinDesk, Drift Raises $3.8M](https://www.coindesk.com/business/2021/10/26/solana-based-perpetual-swaps-dex-raises-38m))
  - **Investment Vehicle**: Reported as a token sale, with the instrument not named ([CoinDesk, Drift Raises $3.8M](https://www.coindesk.com/business/2021/10/26/solana-based-perpetual-swaps-dex-raises-38m)).
  - **Date Of Sale**: October 2021 ([CoinDesk, Drift Raises $3.8M](https://www.coindesk.com/business/2021/10/26/solana-based-perpetual-swaps-dex-raises-38m)).
  - **Number of tokens sold**: The per-round amount is not disclosed. The three rounds together hold the 220,000,000 DRIFT Strategic Participants allocation, 22% of supply ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)).
  - **Vesting Schedule**: Fully unlocked as of November 2025 ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)).
- **Series Name**: Series A, $23.5 million led by Polychain Capital ([Drift's Series A Announcement](https://www.drift.trade/updates/drifts-series-a-announcement))
  - **Investment Vehicle**: The instrument is not disclosed ([Drift's Series A Announcement](https://www.drift.trade/updates/drifts-series-a-announcement)).
  - **Date Of Sale**: May 2023 ([Drift's Series A Announcement](https://www.drift.trade/updates/drifts-series-a-announcement)).
  - **Number of tokens sold**: The per-round amount is not disclosed, within the 22% Strategic Participants allocation ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)).
  - **Vesting Schedule**: Past a 1-year cliff and about 50% to 75% unlocked as of November 2025 ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)).
- **Series Name**: Series B, $25 million led by Multicoin Capital ([Drift Raises $25M in Series B](https://www.drift.trade/updates/drift-raises-25m-in-series-b-funding-led-by-multicoin))
  - **Investment Vehicle**: Reported as an all-token round, with the instrument not named ([Fortune, Drift Series B](https://fortune.com/crypto/2024/09/19/drift-solana-multicoin-crypto-funding-series-b/)).
  - **Date Of Sale**: September 2024 ([Drift Raises $25M in Series B](https://www.drift.trade/updates/drift-raises-25m-in-series-b-funding-led-by-multicoin)).
  - **Number of tokens sold**: The per-round amount is not disclosed, within the 22% Strategic Participants allocation ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)).
  - **Vesting Schedule**: Unlocking linearly and ongoing as of November 2025 ([Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025)).

### 11. Previous Exploits Affecting The Native Token

Instructions: If any, list prior exploits or incidents that directly affected the token, token supply, tokenholder balances, token contract, minting controls, burn mechanics, or custody of token supply. This question is not asking about general protocol, application, or smart contract exploits unless the incident directly affected the native token itself.

If **no prior incidents**, state this explicitly (e.g., "No exploits affecting tokenholders or protocol funds as of YYYY-MM-DD").
- (a) Date & component affected — Date (YYYY-MM or YYYY-MM-DD), chain(s)/component affected.
- (b) Exploit vector summary — Plain-language summary of the exploit vector (what the hack was).
- (c) Quantified impact — Quantified impact (assets/tokens affected or a clear "no loss of funds" statement).
- (d) Remediation/response taken — Remediation/response taken (patches, upgrades, governance actions, compensation).
- (e) Current status — Current status (resolved, in litigation, under investigation, refunded, etc.).
- (f) References (optional) — References (optional): link(s) to post-mortem/advisory/PR.

#### (a) Date & component affected

The incident took place on April 1, 2026 on Solana. The attacker took over the admin authority of the Drift exchange program through the Security Council multisig and drained the protocol's custody of user assets. DRIFT tokens in custody were not taken, but the Security Council that controlled DRIFT governance operations was compromised and the DRIFT price fell.

(Source: [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [Chainalysis, Lessons From the Drift Hack](https://www.chainalysis.com/blog/lessons-from-the-drift-hack/))

#### (b) Exploit vector summary

Over about six months, attackers posing as a quantitative trading firm socially engineered Security Council signers. From March 23, 2026 they obtained pre-signed transactions using Solana durable nonces, and on March 26 the Security Council multisig was migrated to a 2-of-5 threshold with no timelock. On April 1 the attacker used those transactions to transfer admin control, listed a fake CarbonVote Token as collateral with a manipulated oracle, removed withdrawal limits and withdrew assets. Drift said the attack did not exploit a vulnerability in its programs and that there is no evidence of compromised seed phrases. Mandiant attributed the attack to UNC6862, a North Korean actor.

(Source: [Chainalysis, Lessons From the Drift Hack](https://www.chainalysis.com/blog/lessons-from-the-drift-hack/), [The Hacker News, Drift Loses $285 Million](https://thehackernews.com/2026/04/drift-loses-285-million-in-durable.html), [Drift Recovery Update June 3, 2026](https://www.drift.trade/updates/drift-recovery-update-june-3-2026))

#### (c) Quantified impact

The attacker took $295,706,374.93 in assets, including $159.33 million of JLP, $71.42 million of USDC, $11.32 million of cbBTC and $10.43 million of SOL. 8,743,353.07 DRIFT remained in the protocol and was not stolen. The Insurance Fund was unaffected. The DRIFT price fell about 25% on the day.

(Source: [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [FXStreet, Drift Protocol Suffers $280M Attack](https://www.fxstreet.com/amp/cryptocurrencies/news/solana-dex-drift-protocol-suffers-280m-attack-governance-token-drops-25-202604012029))

#### (d) Remediation/response taken

Drift paused the protocol, froze about 3.36 million USDC through Circle's CCTP and offered a 10% bounty, later run as a public bounty with Bybit. About $9.2 million more was frozen after the attacker moved funds through Tornado Cash in August 2026. Tether committed up to $127.5 million and partners up to $20 million. The exchange was rebuilt on a new program address with rotated keys, audited by OtterSec, and relaunched as Velocity with new admin key tiers and durable nonces disabled. DIP-10 proposed converting remaining borrow and lend assets to stablecoins for a recovery pool, and affected users received DFX tokens worth $1 of verified loss each, 299,500,810.998 in total, redeemable from the pool. Insurance Fund depositor assets became available for withdrawal on July 7, 2026.

(Source: [Recovery Plan for Affected Users](https://www.drift.trade/updates/recovery-plan-for-affected-users), [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [DIP-10 Treatment of Remaining Asset in Borrow Lend](https://driftgov.discourse.group/t/dip-10-treatment-of-remaining-asset-in-borrow-lend/342), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Velocity Audits](https://docs.velocity.exchange/protocol/risk-and-safety/audits), [Drift Foundation on X](https://x.com/DriftFDN/status/2105301927865237620))

#### (e) Current status

The incident is unresolved and under investigation as of 2026-10-12. The recovery pool held about 3.1 million USDT when DFX claims opened, an early redemption value of about $0.0104 per DFX, or about 1% of losses. The stolen funds were bridged to Ethereum as about 130,259 ETH across four wallets. As of the Foundation's September 30, 2026 update, three of those wallets had not moved and held 107,165 ETH, while about 23,094 ETH was sent into Tornado Cash on July 23, 2026. Recovered funds go to the DFX recovery pool, and DFX claims stay open until January 1, 2028.

(Source: [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Recovery Plan for Affected Users](https://www.drift.trade/updates/recovery-plan-for-affected-users), [Drift Foundation on X](https://x.com/DriftFDN/status/2105301927865237620))

#### (f) References (optional)

The incident updates, the recovery plan and the DFX claim page are the primary references, and Chainalysis published an independent analysis.

(Source: [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [Recovery Plan for Affected Users](https://www.drift.trade/updates/recovery-plan-for-affected-users), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Chainalysis, Lessons From the Drift Hack](https://www.chainalysis.com/blog/lessons-from-the-drift-hack/))

### 12. Material Risk Factors (Regulation, Technology, Token Economics)

Instructions: Describe material risk factors across the three categories below. Each category includes prompts to address at a minimum.
- (a) Regulatory, Legal & Tax Risks — Describe how evolving laws and regulations could affect the project by answering, at a minimum, questions like:

- **Impact of Regulatory Change on TGE and Listings:** (If applicable) How could evolving or conflicting laws and regulations affect your ability to complete the TGE, deliver tokens to purchasers, and list or maintain the token on trading venues in key jurisdictions?
- **Entity-Level Regulatory Impact:** (If applicable) How could regulatory or legal changes impact your core entities (Foundation, DevCo, DAO, affiliated service providers), including enforcement actions, licensing requirements, or forced changes to structure or operations?
- **Tokenholder Tax Treatment:** (If applicable) What uncertainties exist around how tokenholders may be taxed, and make clear that tokenholders are responsible for understanding their own tax obligations?
- **Jurisdictional & User Access Restrictions:** (If applicable) If the project restricts access for certain jurisdictions or user types (e.g., U.S. persons, sanctioned countries, retail vs. professional), what are those restrictions and what risks do they create for users and for the project?
- (b) Protocol, Technology & Security Risks — Describe risks to network and contract reliability, correctness, and safety by answering, at a minimum, questions like:

- **Bugs and Design Flaws:** (If applicable) What bugs, design flaws, or implementation errors could exist in your core protocol code, smart contracts, and any bridges, rollups, or oracles that you depend on, and how could these lead to loss of funds or disruption of the protocol?
- **Security Measures & Their Limitations:** (If applicable) What security measures have you taken (audits, formal verification, bug bounties), and what types of failures might these measures still fail to detect or prevent?
- (c) Token Economics, Unlocks & Incentive Risks — Describe how the token's economic design and supply schedule could affect holders by answering, at a minimum, questions like:

- **Critical Economic Assumptions:** (If applicable) Which economic assumptions (e.g., staking yields, fee revenue, liquidity incentives, MEV capture, demand for blockspace) are critical for protocol security, utility, and governance, and what happens if those assumptions fail?
- **Governance Control over Monetary Policy & Rewards:** (If applicable) To what extent can governance change monetary policy, fee parameters, or reward allocations (e.g., inflation rate, treasury flows, incentive programs), and how could such changes adversely affect tokenholders?

#### (a) Regulatory, Legal & Tax Risks

**Impact of Regulatory Change on TGE and Listings:**

DRIFT launched in May 2024 and has no pending TGE, so regulatory risk falls on continued trading. DRIFT trades on centralized venues including KuCoin and Upbit, and a change in how regulators classify governance tokens or perpetual DEX tokens could lead venues to delist it. The token's role is also uncertain because the Foundation said on September 30, 2026 that it is evaluating the best path forward for DRIFT, which could change how exchanges treat the asset.

(Source: [KuCoin, DRIFT Listing](https://www.kucoin.com/announcement/en-drift-protocol-drift-gets-listed-on-kucoin-world-premiere), [CoinGape, DRIFT Upbit Listing](https://coingape.com/drift-price-skyrockets-100-to-hit-ath-on-major-listing/), [Drift Foundation on X](https://x.com/DriftFDN/status/2105301927865237620))

**Entity-Level Regulatory Impact:**

The Drift Foundation is a Cayman Islands foundation company, and the Velocity operator, Lumen Collective Ltd, contracts under Panamanian law. Perpetual futures trading is a regulated activity in many jurisdictions, and new licensing or enforcement action against offshore derivatives venues could force Velocity to restrict more users or change its structure. The April 2026 exploit, attributed to a North Korean actor, involves law enforcement and sanctions-related recovery work, which adds legal exposure for the entities.

(Source: [Drift Constitution](https://drift.foundation/docs), [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt), [Drift Recovery Update June 3, 2026](https://www.drift.trade/updates/drift-recovery-update-june-3-2026))

**Tokenholder Tax Treatment:**

Tax treatment is uncertain for DRIFT received through the Launch Airdrop and FUEL rewards, for delegated or governance-related holdings, and for DFX recovery tokens received for exploit losses. The Velocity Terms of Use state that users are solely responsible for reporting and paying any taxes on their use of the Services. Tokenholders are responsible for understanding and meeting their own tax obligations in their jurisdictions.

(Source: [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt), [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions))

**Jurisdictional & User Access Restrictions:**

Velocity perpetual contracts are not offered to persons in the United States. The Terms of Use bar residents of restricted territories including Canada, the United Kingdom, Cuba, Iran, North Korea, Russia, Syria, Venezuela and the Crimea, Donetsk and Luhansk regions, plus FATF high-risk jurisdictions and sanctioned regions, and prohibit VPN use to get around these limits. These restrictions narrow the user base and can lead to account action for users who misstate their location.

(Source: [Velocity Exchange Terms of Use](https://assets.velocity.exchange/docs/terms-of-use.txt))

#### (b) Protocol, Technology & Security Risks

**Bugs and Design Flaws:**

Drift has suffered two major failures. On May 11, 2022 the original Drift v1 was paused after $8.72 million of collateral was withdrawn in about 12 hours, caused by a withdrawal accounting flaw and unchecked leverage during the LUNA crash, and v1 was wound down with $19.5 million repaid to traders. On April 1, 2026 attackers used pre-signed admin transactions to take $295.7 million. Velocity's own audit found 154 issues, including 41 high-severity findings that were fixed, and the protocol depends on oracles and admin-set parameters that can fail.

(Source: [Drift Incident Report Post-Mortem](https://driftprotocol.notion.site/Drift-Incident-Report-Post-Mortem-9cd6856a80eb44e79fd1df65af6f1ae1), [Incident Recovery Update](https://www.drift.trade/updates/incident-recovery-update-april-16-2026-now), [Velocity Audits](https://docs.velocity.exchange/protocol/risk-and-safety/audits))

**Security Measures & Their Limitations:**

The protocol was audited by Trail of Bits and Neodyme before the fork and by OtterSec for Velocity, and it runs a bug bounty that pays up to $100,000 for critical findings. Velocity uses tiered admin keys with a timelock on warm changes and a pause-only key. The 2026 exploit came through social engineering of key holders, which audits and bug bounties do not cover, and Velocity does not publish key custody or signing thresholds. The disclaimer states the protocol is experimental and provided as is.

(Source: [Velocity Audits](https://docs.velocity.exchange/protocol/risk-and-safety/audits), [Bug Bounty](https://docs.velocity.exchange/protocol/risk-and-safety/bug-bounty), [Admin Keys](https://docs.velocity.exchange/protocol/risk-and-safety/admin-keys), [Disclaimer](https://docs.velocity.exchange/protocol/legal-and-regulations/disclaimer))

#### (c) Token Economics, Unlocks & Incentive Risks

**Critical Economic Assumptions:**

DRIFT has no revenue share, so its value depends on demand for governance over the exchange. Velocity must rebuild trading volume after the exploit, and 60% to 90% of its Net Protocol Revenue goes to DFX holders before it can fund anything else. Unlocks of Series B and Protocol Development tokens continue to add supply, with circulating supply at about 726 million of 1 billion DRIFT as of 2026-10-12.

(Source: [DFX Claim and Redemptions](https://www.drift.trade/updates/dfx-claim-and-redemptions), [Update to Drift Tokenomics November 2025](https://www.drift.trade/updates/update-to-drift-tokenomics-november-2025), [CoinGecko, Drift Protocol](https://www.coingecko.com/en/coins/drift-protocol))

**Governance Control over Monetary Policy & Rewards:**

DRIFT supply cannot be increased because the mint authority is null. Governance and the Security Council can change fee splits, contributor payments and reward programs, as with DIP-8, DIP-9 and the FUEL program, and the Foundation controls when treasury and ecosystem tokens are distributed. The Foundation's review of the best path forward for DRIFT could change the token's role in ways that hurt holders.

(Source: [Solscan, DRIFT Token](https://solscan.io/token/DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7), [DIP-8 Update to Trading Fee Distribution](https://driftgov.discourse.group/t/dip-8-update-to-trading-fee-distribution/300), [DIP-9 Support Ongoing Protocol Development and Growth](https://driftgov.discourse.group/t/dip-9-support-ongoing-protocol-development-growth/316), [Drift Foundation on X](https://x.com/DriftFDN/status/2105301927865237620))

## Token Addresses and Deployments

### 13. [Optional] Token Addresses and Deployments

Instructions: Identify to the best of your ability the token's current deployments across chains, including project-issued deployments, project-endorsed representations, and, if possible, documented third-party wrapped or bridged representations.

For each entry, provide:

- **Token Contract Address or Chain-Specific Asset Identifier**
- **Chain**
- **Deployment Type:** Protocol-level asset / Direct token issuance / Wrapped or bridged representation
- **Project Relationship:** Native-token / Project-endorsed / Endorsed third-party / Third-party, endorsement not established / Explicitly unsupported
- **Supporting Source:** Link to supporting source

Multiple entries on the same chain are permitted.

**Definition:** A protocol-level asset is an asset whose balances and transfers are handled directly by the blockchain's core rules, rather than by a token smart contract. For protocol-level assets without a token contract address, enter "No contract address" and identify the asset and chain.

| Token Contract Address or Onchain Asset Identifier | Chain | Deployment Type | Project Relationship | Supporting Source |
| --- | --- | --- | --- | --- |
| DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7 | Solana | Direct token issuance | native-token | https://solscan.io/token/DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7 |

## Attribution

This Token Transparency Filing is provided for general informational purposes only and does not verify or warrant the accuracy of individual answers.