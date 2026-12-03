<!--
Source: https://blockworks.com/token-transparency/filing/jito
Fetched: 2026-12-02 (IST), via HTTPS GET of the public filing page; text is the page's own "markdownDownload" export (f428edba-d2b5-45ad-aed9-b9e44c468b08.md).
Filing id: f428edba-d2b5-45ad-aed9-b9e44c468b08 | framework B2 | TTF v2.0 | filed 2026-06-18 | status current | Partial - 4 gaps | source Issuer
Blockworks asset slug (matches Coingecko coin id where noted in SPEC): jito-governance-token
Saved for research only. Text is the issuer's filing as published by Blockworks; not edited.
-->

# Token Transparency Filing — Jito

- Filing: f428edba-d2b5-45ad-aed9-b9e44c468b08
- Filing type: B2
- TTF version: 2.0
- Filed: 2026-06-18
- Source: issuer-filed

## Project & Team

### 1. Description of Project

Instructions: Provide a narrative description of the purpose of the project.

Jito Network is Solana’s Market Layer -- the execution, capital, and incentives protocols that
allow the onchain economy to function. These protocols include BAM, Solana’s next-generation
block building infrastructure built to support Internet Capital Markets; JTX, Jito’s professional
trading desk, which brings institutional-grade market access infrastructure directly to users;
JitoSOL, the ideal currency for ICM; and JTO, Jito’s value-capture token that benefits from
Solana’s growth and governs Jito’s decision making.

### 2. Known Project Team

Instructions: For each existing entity, list key team members with full name, official title, and prior experience. Explicitly mark non-existent entities.

#### Labs / DevCo

| Full Name | Official Title | Prior Experience |
| --- | --- | --- |
| Lucas Bruder | CEO | Tesla, Built Robotics |
| Zano Sherwani | CTO | Parsec, Amazon |

#### Foundation

| Full Name | Official Title | Prior Experience |
| --- | --- | --- |
| Brian Smith | President | Evercore, Scopia Capital Management |

#### DAO / Onchain Governance

| Full Name | Official Title | Prior Experience |
| --- | --- | --- |
| Nick Almond | Head of Governance | Nick has specialised in governance for 13 years, with 6 years full time crypto experience. He specialises in DAO governance, cryptoeconomics and broader governance theory and practice spanning institutional governance and blockchain architecture. |

### 3. DAO Structure

Instructions: Describe DAO governance, powers, economic rights, and control surfaces. If no DAO exists, state so and still address current tokenholder governance rights and economic arrangements.
- (a) IP ownership & control — State what IP the DAO owns or controls (e.g., codebases/repos, trademarks/brands). Note any license if relevant.
- (b) Contract/admin powers — List on-chain or administrative authorities and limits: pause/upgrade roles, governance-executor authorities, and the method of authority for each.
- (c) Locked-token rights (conditional) — If locking/staking for additional rights exists, explain the additional rights and what tokenholders can and cannot decide. If no locking mechanism exists, leave absent.
- (d) Current tokenholder governance rights and economic arrangements — If any, describe current governance rights of tokenholders and presently operative rights or arrangements relating to treasury actions, fee-routing, rewards, buybacks, or other protocol-controlled resources. If none, state that explicitly.
- (e) Control surface reliance — If any, briefly describe the anticipated or possible evolution of the protocol's governance/control model.
- (f) Dissolution authority — State who can dissolve/wind up the DAO and by what mechanism.

#### (a) IP ownership & control

The DAO governs the Jito Network, a decentralised Solana-based protocol. The DAO has
authority over direct changes to protocol source code and related parameters. Key protocol
components include the JitoSOL stake pool programs, StakeNet (automated stake pool
management), the tip distribution program, and associated infrastructure. Core codebases are
open source and hosted publicly (github.com/jito-foundation). The Jito Foundation, a Cayman
Islands foundation company, holds trademarks and branding associated with Jito and maintains
the jito.network interface. The Foundation serves as an operational and legal wrapper for the
DAO's decisions.

#### (b) Contract/admin powers

Jito DAO has broad execution and governance authority over the Jito Network. The DAO
operates via the spl-governance programme and follows an open and public governance
process mediated via its Jito Improvement Proposal (JIP) process. The DAO owns and governs
core Jito Network products including, the Jito Stake Pool ensuring users and tokenholders can
always interrogate material changes to the protocol before they happen. At least 1% of the total
supply must vote on any changes, with a simple majority vote required as a passing threshold.
A Security Council exists that utilises a 4 of 7 spl-governance structure, which is only called into
action for bug fixes, or necessary programme upgrade paths that cannot be feasibly executed
via trustless execution. A Dev Council is in the process of being formalised in an updated Jito
Constitution, which will own some tightly defined programme upgrade and parameter authorities
for programs for StakeNet. The Dev Council does not control any user funds and only operates
with the function of operationalising the mandates authorised by the JIP process. Both the
Security Council and Foundation have veto authority over governance decisions, which have
never been utilised and are only used in extreme circumstances.

#### (c) Locked-token rights (conditional)

No locking or staking mechanism exists for JTO governance. Voting power is 1 JTO = 1 vote
and may be freely delegated. JitoSOL is a liquid staking token representing staked SOL
positions and accumulated rewards; it will soon have governance rights at the Solana protocol
level as per JIP-31. There are no additional rights tied to token locking or staking duration.

#### (d) Current tokenholder governance rights and economic arrangements

Tokenholders have governance power over the Treasury's fee streams, including 6% of all Jito
tips, 4% JitoSOL liquid staking fees, current and future BAM fees (including unwrapping fees),
and Interceptor fees. The DAO constitution lays out the DAO's scope and powers.
The DAO has recently authorised a Cryptoeonomics subDAO (The CSD), with the mandate to
build a set of value accrual primitives and experiment with different forms of buybacks. The CSD
recently executed a DAO directive to execute buybacks utilising 100% of protocol revenue over
a 6-month period, before shifting to utilising those funds for accelerating BAM through a
BAM-subsidy program. The goal of The CSD is to integrate a set of value accrual mechanisms
into the DAO, giving it the capabilities to utilise its fee streams to shift between value accrual
and growth modes depending on network priorities.

#### (e) Control surface reliance

As authorised by JIP-17 CSD has the mandate to integrate a set of mechanisms into the DAO
utilising a primitive called the ‘Rev Splitter.’ This will allow DAO votes to trigger buybacks and
other future value accrual mechanisms, splitting collected fees across multiple possible value
accrual paths.
JIP-31 has authorised the DAO to create tooling that will facilitate JitoSOL to participate fully in
the Solana governance processes, which have been recently drafted in The Solana
Constitution. When the protocol level governance primitive comes online JitoSOL holders will
direct the stake pool to vote in key network governance decisions.

#### (f) Dissolution authority

Tokenholders may wind up the Foundation via JIP and Tokenholder Vote. This follows the
standard JIP process. The Foundation's Bylaws also provide that, in any conflict between
Foundation Directors and Tokenholders, the Tokenholders' decision prevails unless a different
outcome is required under Cayman Islands law.

### 4. Primary Foundation

Instructions: Describe the Primary Foundation, including entity details, IP ownership, governance or token powers, contract/admin powers, and economic arrangements. If it does not exist, state so explicitly.
- (a) Entity — Type and jurisdiction.
- (b) IP ownership & control — What IP the entity owns/controls and an explanation of any subsidiary entities.
- (c) Powers over DAO, treasury, protocol-controlled resources, and token administration — If any, describe current powers over DAO governance, treasury actions, protocol-controlled resources, token administration, or reward parameters, and the method/threshold for each.
- (d) Powers over DevCo — Explain whether the Foundation can exert direct or indirect influence over decision-making of the Developer Company.
- (e) Contract/admin powers — Pause/upgrade/governance-executor authorities and the method/threshold for each.
- (f) Current economic arrangements and distribution policies — Describe current governance-approved, contractual, or programmatic mechanisms by which protocol-controlled resources may be directed to this entity, its equityholders, contributors, or other participants. If none exist, state that explicitly.

#### (a) Entity

JIto Foundation is a Foundation Company that is incorporated in the Cayman Islands.

#### (b) IP ownership & control

The Jito Foundation owns the intellectual property for a comprehensive suite of open-source
software tools and protocols built primarily on the Solana blockchain. Its portfolio spans core
validator and MEV infrastructure (jito-solana, jito-relayer, jito-programs, jito-tip-router),
staking and restaking tools (StakeNet, stakenet-simulator, stake-pool, stake-deposit-interceptor, restaking), and node consensus network (NCN) tooling
(jito-bls-ncn, ncn-program-template-bls, ncn-portal, ncn-portal-admin). Developer utilities
and streaming tools include geyser-grpc-plugin, jito-bytemuck, jito-account-traits-derive, jito-bell, and jito-omnidocs, while the BAM ecosystem is covered by bam-plugins, bam-api-client, and jito-bam-boost-cli. The Foundation further owns governance-ui (Jito
Realms), kobe, priority-fee-sharing, commonware-avs-router, commonware-avs-node, commonware-avs-router-solana, jito-stake-unstake-reference, squads-v4, and jito-whitelist-management — collectively representing its full-stack ownership of the
infrastructure underpinning Jito's MEV, staking, restaking, and governance capabilities on
Solana.

#### (c) Powers over DAO, treasury, protocol-controlled resources, and token administration

The Foundation has no control over the protocol’s treasury or the DAO. The Foundation will
assist with the execution of a JIP if the proposal is passed and requires specific action.

#### (d) Powers over DevCo

The Foundation and Development Company are independent entities that are connected via a
services agreement. Foundation does not have any control over the Development Company.

#### (e) Contract/admin powers

The Foundation does not have any direct control or administrative powers over the DAO. There
is a Security Council that provides any necessary control and administration for DAO activities.

#### (f) Current economic arrangements and distribution policies

No revenue is distributed to The Foundation and no arrangement exists currently.

### 5. Primary Developer Company

Instructions: Describe the Primary Developer Company, including entity details, IP ownership, governance or token powers, contract/admin powers, and economic arrangements. If it does not exist, state so explicitly.
- (a) Entity — Type and jurisdiction.
- (b) IP ownership & control — What IP the entity owns/controls and an explanation of any subsidiary entities.
- (c) Powers over DAO, treasury, protocol-controlled resources, and token administration — If any, describe current powers over DAO governance, treasury actions, protocol-controlled resources, token administration, or reward parameters, and the method/threshold for each.
- (d) Powers over Foundation — Explain whether the Developer Company can exert direct or indirect influence over decision-making of the Foundation.
- (e) Contract/admin powers — Pause/upgrade/governance-executor authorities and the method/threshold for each.
- (f) Current economic arrangements and distribution policies — Describe current governance-approved, contractual, or programmatic mechanisms by which protocol-controlled resources may be directed to this entity, its equityholders, contributors, or other participants. If none exist, state that explicitly.

#### (a) Entity

C- Corp, Delaware

#### (b) IP ownership & control

Jito Labs owns the IP for a broad portfolio of open-source developer tools and SDKs built
around the Solana blockchain and MEV infrastructure. Its core offerings include multi-language
JSON-RPC SDKs (jito-rust-rpc, jito-js-rpc, jito-go-rpc, jito-py-rpc) and higher-level SDKs
(jito-ts, jito-rs, jito-python), alongside MEV-focused tooling such as mev-protos, bam-protos, mev-bot, searcher-examples, and mev-claim-reconciler. Blockchain data and infrastructure
tools include shredstream-proxy, solana-snapshot-etl, memento, and a solana fork,
supported by lower-level utilities like fd_ed25519 (Firedancer ed25519 bindings), five8, json-rpc-client, axum-jrpc, and autoclock-validator. Networking and systems libraries round
out the portfolio with nats.rs, rust-zmq, zenoh, tower-http, zstd-rs, governor, RSA, and jupiter-api-rust-example. Documentation is maintained via jito-docs. Together, these
repositories represent Jito Labs' full-stack developer IP spanning MEV infrastructure,
multi-language SDKs, blockchain data tooling, and supporting systems libraries.

#### (c) Powers over DAO, treasury, protocol-controlled resources, and token administration

Jito Labs does not hold or exercise any powers over DAO governance, treasury actions,
protocol-controlled resources, token administration, or reward parameters.

#### (d) Powers over Foundation

It cannot; Labs does not vote its tokens in governance decisions (whether they affect the
Foundation or not)

#### (e) Contract/admin powers

Jito Labs does not have any unilateral authority over any smart contracts in Jito network. Core
Contributors to the Jito Network including certain Jito Labs employees control various multisigs
associated with the protocol. These have abilities to alert certain parameters (e.g., JitoSOL validator
delegation) but ultimate upgrade authority and control resides with the DAO, if it exists at all.

#### (f) Current economic arrangements and distribution policies

Jito Labs is the primary service provider for the Jito Network. Labs holds JTO tokens on its
balance sheet as part of the initial team allocation, and employs 26 people who have both
tokens and equity. The Jito Foundation pays Jito Labs as its primary technical services provider.

### 6. Affiliated Protocol Contributor

Instructions: Identify affiliated protocol contributors and explain their control, funding, or operational relationship to the project. If none exist, state so explicitly.
- (a) Identity & role — Legal name, entity type, jurisdiction, and role.
- (b) Parameter control & scope — If any, what major protocol parameters the APC controls; include the method of authority. If none, say so.
- (c) Contract/admin powers — If any, provide pause/upgrade powers, governance-executor authorities and limitations; include the method/threshold for each. If none, say so.
- (d) Compensation and material economic arrangements — If any protocol-generated resources or economic value is dynamically routed to the APC, describe the arrangement. If none, state that explicitly.

#### (d) Compensation and material economic arrangements

Blockworks note: The DAO engages with trusted contractors on occasion where additional development
capacity is required, specifically for DAO and protocol enhancement work. Projects are paid in
monthly increments. Each month a domain specific subDAO approves, or discontinues funding
via 4 of 6 decision making. The DAO makes no long term commitments to third party
contractors, or contributors unless fully protocolised at this stage. Currently we do not have any
active APCs.

## Token Supply

### 7. Initial Allocation

Instructions: Disclose launch and initial supply details in a single initial allocation schedule covering the token's launch. Include:
- (a) Launch supply totals — The total number of tokens issued at launch, the total number of tokens locked at launch, and the total number of tokens unlocked at launch.
- (b) Recipient categories & use of funds — The recipient categories with brief explanations as to how the category will use the tokens so an auditor can distinguish each bucket.
- (c) Initial price per token — The expected initial price per token.
- (d) Ticker / market symbol — The ticker/market symbol.
- (e) Total supply & supply regime — The total supply and whether the supply is fixed (if not explain inflation rate or deflation rate).
- (f) Initial vesting / release schedules — The initial vesting/release schedules (identify which categories/recipients are subject to vesting and the high-level timing logic).

#### (a) Launch supply totals

JTO launched with 1 billion tokens. Initial circulating supply (total supply minus Foundation allocation and locked supply) was 115,000,000 JTO. Initial float (All unlocked tokens) was 532,857,143 JTO.

#### (b) Recipient categories & use of funds

[withheld]

#### (c) Initial price per token

No fixed price.

#### (d) Ticker / market symbol

JTO

#### (e) Total supply & supply regime

JTO was launched with a fixed supply to begin with, but as tokenomics have evolved via governance JTO has had, and is planning to have, deflationary mechanisms in the future.

#### (f) Initial vesting / release schedules

All locked tokens were subject to a one year vest, three year linear unlock

### 8. Vesting Insider Tokens

Instructions: If there are not post-TGE token compensation plans state explicitly they do not exist. If there are then state the:

- A) Post-TGE employee lock as % of circulation. State the current total amount of tokens locked or unvested attributable to post-TGE employees, expressed as a percentage of current circulating supply. If circulation isn't used, an explicitly labeled equivalent (e.g., "% of total supply" or "% of FDV") is acceptable. Must include an "as of" timestamp.
- B) Typical post-TGE vesting schedule. Describe the standard vesting terms used for post-TGE grants, including: cliff length (or "no cliff"), vesting frequency (e.g., monthly/quarterly), and total duration. If variants exist (e.g., performance grants), note the typical range.

a.) All tokens for pre-TGE founding Labs employees vested over three years starting at TGE
(December 7, 2023) with a 12-month cliff. For post-TGE employees, each token compensation
plan has a 12-month cliff and 36 to 48 month vesting period based on the relevant employee's
token grant date. Of the 245 million tokens allocated to Labs, 136 million had vested as of Q1
2026.
b.) Jito does not disclose this information publicly.

### 9. Disclosure of Token Advisory Billings

Instructions: Disclose token-based compensation for external advisors and service providers (e.g., legal, marketing, technical, growth) funded from the on-chain treasury or token reserves held by the Foundation, Labs/DevCo, or similar entities. You do not need to disclose individual names, roles, salaries, or any advisors receiving fiat-only compensation.

Provide:

- (a) Whether any such token-based payments or advisory commitments exist (or explicitly state that no token-based compensation for advisory commitments exist).
- (b) The total token allocation across all advisory services (tokens paid and/or reserved in aggregate).
- (c) The payer entity (e.g., Foundation, Labs/DevCo, DAO/treasury).
- (d) A brief description of the advisory/services (e.g., "legal and regulatory advisory," "growth and BD support," "security advisory").

Blockworks note: There is no token based compensation funded from the on-chain treasury.

### 10. KOL Marketing Activities

Instructions: Disclose ongoing KOL/influencer relationships that partially or fully received tokens for payment. Do not need to disclose KOL/influencers that do not receive tokens for payment. Use lettered sub-items:

- **(a) Existence & scope:** State plainly whether KOLs receive tokens for payment, if none say so.
- **(b) Usernames & roles:** List **usernames/handles (with platforms)** for participating KOLs and describe their roles/activities. Legal names are not required.
- **(c) Token allocation & vesting/locks:** Say whether tokens were allocated to KOLs. If **yes**, provide the **aggregate token amount across all KOLs** and summarize **vesting/lock terms** (e.g., cliff and vest length, or "no vest/locks").

Blockworks note: Jito has not made any payments to KOLs.

### 11. Labelled Unissued & Operational Token Wallets

Instructions: Publicly label all wallets that hold Unissued Tokens (e.g., foundation, operations, treasury, investor reserve), keep each category in distinct wallets (a unique address per category), and disclose who controls each wallet (DAO multisig, foundation, labs/devco, operations, or contract controller + admin). Include one verification link per wallet (docs or explorer).

**Definition:** Unissued Supply = tokens authorized by the contract but not yet issued to any party; where they sit (treasury or mint authority) does not change that they are unissued. For instance: if a token has a total supply cap of 1B, and 400M tokens have been issued to investors, the team, and users (whether vested or unlocked), then those 400M count as issued supply. The remaining 600M are authorized but unissued supply, even if they are already minted into a DAO treasury wallet.

| Title | Primary Function | Chain | Address | Control Mechanism | Explorer Link |
| --- | --- | --- | --- | --- | --- |
|  | Foundation Wallet | solana | HLksszpjGgiRb yumXyQe5Vpm JLuJEnf6YcRz ghyDc8Fo | multisig | https://solscan.io/account/HLk sszpjGgiRbyu mXyQe5VpmJ LuJEnf6YcRzg hyDc8Fo |
|  | DAO Treasury Wallet | solana | 5eosrve6LktM ZgVNszYzebg mmC7BjLK8No WyRQtcmGTF | DAO | [https://solscan.io/account/5eosrve6LktMZgVNszYzebgmmC7BjLK8NoWyRQtcmGTF](https://solscan.io/account/5eosrve6LktMZgVNszYzebgmmC7BjLK8NoWyRQtcmGTF) |

## Market Structure

### 12. Market Maker Agreements & Deals

Instructions: Projects must disclose all material terms of market-making arrangements that affect token liquidity. If the project has no agreements or deals with market makers, state that explicitly; doing so earns full credit. For each market maker, include in a table:

- (a) **Market maker's name** — the market maker's name;
- (b) **Token allocation or loaned amount** — the token allocation or loaned amount as a percentage of total supply;
- (c) **Duration/term of agreement** — the duration/term of the agreement; and, where applicable,
- (d) **Name of agreement structure** — label the financial vehicle being used in the agreement (i.e. loan, option/call, retainer model) without describing trading strategy or expected outcomes.

If the project has no agreements or deals with market makers, state that explicitly; doing so earns full credit. If no native tokens were loaned or allocated to market makers, state that explicitly; cash/fiat retainers or fees are not required for this item.

- **Market Maker Name**: Ampersan
  - **Token Allocation Committed**: .20%
  - **Term Duration**: 12 months
  - **Structure Name**: Loan + call option
- **Market Maker Name**: GSR
  - **Token Allocation Committed**: .24%
  - **Term Duration**: 12 months
  - **Structure Name**: Loan + call option
- **Market Maker Name**: IMC
  - **Token Allocation Committed**: .15%
  - **Term Duration**: 12 months
  - **Structure Name**: Loan + call option

Blockworks note: Jito has retained the services of Coinwatch to assist with managing agreements with
market makers.

### 13. CEX / DEX Agreements & Deals

Instructions: Projects must disclose all material terms of centralized or decentralized exchange listings that affect token liquidity. For each listing, include in a table:

- (a) **Exchange name / DEX pool** — the exchange name (and, for DEX, the specific pool/pair);
- (b) **Token allocation for listing** — the token allocation supplied or committed for listing as a percentage of total supply;
- (c) **Term Duration** — the duration/term of any listing lockups, liquidity, or incentive programs; and, where applicable,
- (d) **Native-token listing fees** — whether any listing fees were paid in native tokens, with amounts (tokens or % of supply), recipients, and any vesting or lock terms tied to the partnership.

If the project has no agreements or deals with CEX or DEX, state that explicitly; doing so earns full credit. If no native-token listing fees were paid, state that explicitly; cash/fiat fee amounts are not required for this item.

Blockworks note: No JTO tokens were ever distributed with respect to agreements or deals with CEXs /
DEXs.

### 14. Liquidity Deals and Market Activity

Instructions: If a category does not exist or is not applicable, make that clear in plain language (no specific wording required).

- **(a) Buybacks & re-release (bought-back tokens only):** source of funds (e.g., % of revenue), treatment (burn/treasury/POL), controller/approvals (DAO, multisig, or contract), and whether bought-back tokens can ever be re-released; if "never," give the mechanism (burn or irrevocable timelock); otherwise state the re-release policy.
- **(b) Protocol-owned liquidity (POL):** where deployed, total token or dollar size across all deployments, controller, and unwind/exit policy.
- **(c) Liquidity deals / purchased TVL:** the total size across all deals, and where the capital participates - no counterparty names needed.
- **(d) Token-secured loans/lines (incl. against unissued tokens):** principal, **gross position size**, collateral, counterparties, and unwind/exit policy.

- **Token repurchases or secondary-market accumulations (if any)**: Jito does not disclose this information publicly
- **Protocol-owned liquidity (POL)**: Jito does not disclose this information publicly
- **Liquidity deals / purchased TVL**: Jito has not engaged in this activity
- **Token-secured loans/lines (incl. against unissued tokens)**: Jito has not engaged in this activity

## Resources

### 15. Prior Token Sales & Fundraising

Instructions: Disclose all prior token sales by the Project — including fundraising rounds, any material OTC sales to investors, and any discounted market-maker sales. For each sale, provide:

- (a) Series Name / Early-Stage Investment Instrument used (i.e. SAFT, STAMP, SAFE, SAFE+Token Warrant, etc.)
- (b) Date of sale (at least month & year).
- (c) Number of tokens sold (or % of total supply)
- (d) Vesting schedule

If no prior sales occurred, state that explicitly (e.g., "No prior fundraising, OTC, or discounted MM sales have occurred.")

Blockworks note: Jito does not disclose this information publicly.

### 16. Operational Funding, Economic Flows, and Resource Provisioning

Instructions: Provide a narrative description of the Project's material funding sources, economic flows, and operational provisioning, broken out by entity: Foundation, Lab/DevCo, and DAO. If an entity does not exist, state that explicitly. If an entity exists but does not pursue revenue-generating activity, state how it funds or provisions its operations.
- (a) Entity existence — Explicitly state whether each of Foundation, Lab/DevCo, and DAO exists.
- (b) Material sources of funding or economic inflows — For each existing entity, describe its primary sources of operational funding or economic inflows, if any (e.g., service fees, grants, donations, treasury reserves, token reserves, staking rewards, validator/sequencer income, partnership payments, retained revenue, or other protocol-related receipts). If none, state "none."
- (c) Operational use of resources — Briefly describe how those resources are generally used (e.g., development, operations, security, ecosystem support, grants, liquidity support).
- (d) Onchain Resource Usage — Provide links to public dashboards and token holder relations reports that help explain on-chain financial activity, treasury activity, fee flows, rewards, or other protocol-controlled resources. Make certain to explain what each link is for.

#### (a) Entity existence

Our network contributors come primarily from three entities—the Jito Foundation, Jito Labs, and the Jito DAO—though there are also a growing number of other contributor individuals and entities.

#### (b) Material sources of funding or economic inflows

For the Foundation, we describe it as an independent and independently funded nonprofit dedicated to promoting the Jito Network. At TGE, the Foundation was granted 250,000,000 JTO tokens and uses this allocation to fund operations. The DAO has ultimate governance authority over the Foundation and can replace the Foundation board.

For Jito Labs, we describe it as the primary service providers for the Jito Network. In addition to 245,000,000 JTO tokens allocated at TGE. The Jito DAO and Jito Foundation have no formal control over Jito Labs governance or decision making.

For the DAO, we describe it as a decentralized organization governed by the decisions of JTO token holders that earns fees through a variety of fee streams. Tokenholders have governance power over the Treasury's fee streams, including 6% of all Jito tips, 4% JitoSOL liquid staking fees, BAM Plugin fees, and Interceptor fees.

**Current economic rights**

Jito DAO treasury receives revenue from three sources: Block Building (Jito Tips), JitoSOL rewards, and BAM Plugin Fees. Of Jito Tips, 6% goes to the treasury and 30 basis points of that are distributed to staked JTO and JitoSOL holders. Additionally, 4% of total JitoSOL rewards and other ancillary JitoSOL fees are routed to the treasury.

#### (c) Operational use of resources

Network security and ongoing maintenance of the protocol is funded via grants from the Foundation. Grants also fund day to day operations and R&D- some of which is covered by service agreements mentioned above.

#### (d) Onchain Resource Usage

All DAO expenses are related to DAO proposals, which can be tracked via the forum, and in particular via [liquidity mining budgets](https://forum.jito.network/t/jip-34-liquidity-and-incentive-budget/924). DAO revenue and expenses and other relevant details can also be tracked using the following public dashboards: [Jito DAO revenue Dune dashboard](https://dune.com/jito/jito-dao-revenue) and [JTO Economics Hub](https://www.jito.network/jto/),

### 17. Previous Exploits Affecting The Native Token

Instructions: If any, list prior exploits or incidents that directly affected the token, token supply, tokenholder balances, token contract, minting controls, burn mechanics, or custody of token supply. This question is not asking about general protocol, application, or smart contract exploits unless the incident directly affected the native token itself. If no prior incidents, state this explicitly (e.g., "No exploits affecting tokenholders or protocol funds as of YYYY-MM-DD").
- (a) Date & component affected — Date (YYYY-MM or YYYY-MM-DD), chain(s)/component affected.
- (b) Exploit vector summary — Plain-language summary of the exploit vector (what the hack was).
- (c) Quantified impact — Quantified impact (assets/tokens affected or a clear "no loss of funds" statement).
- (d) Remediation/response taken — Remediation/response taken (patches, upgrades, governance actions, compensation).
- (e) Current status — Current status (resolved, in litigation, under investigation, refunded, etc.).
- (f) References (optional) — Link(s) to post-mortem/advisory/PR.

#### (a) Date & component affected

No exploits affecting tokenholders or protocol funds as of 2026-04-23.

#### (b) Exploit vector summary

N/A

#### (c) Quantified impact

N/A

#### (d) Remediation/response taken

N/A

#### (e) Current status

N/A

#### (f) References (optional)

N/A

### 18. [Optional] Offchain Foundation Or DevCo Income Statement

Instructions: Provide a single income statement, expense summary, or comparable operating statement for the primary Foundation or Developer Company. A consolidated or entity-level presentation is acceptable. Balance Sheet and Statement of Cash Flows may be included but are not required. This item is intended to provide transparency into offchain operating resources and expenditures only.

| Line Item | Amount |
| --- | --- |
| Blockworks note: Jito does not disclose this information publicly. |  |

## Token Addresses and Deployments

### 19. [Optional] Token Addresses and Deployments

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
| jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL | Solana | Direct token issuance | native-token | https://solscan.io/token/jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL |

## Attribution

This Token Transparency Filing is provided for general informational purposes only. Blockworks reviews completeness only and does not verify or warrant the accuracy of individual answers. Jito is solely responsible for the content, accuracy, and legality of its disclosures.