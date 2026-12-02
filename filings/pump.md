<!--
Source: https://blockworks.com/token-transparency/filing/pump
Fetched: 2026-12-02 (IST), via HTTPS GET of the public filing page; text is the page's own "markdownDownload" export (f5feb498-c152-4aa9-a932-af7553c8ad47.md).
Filing id: f5feb498-c152-4aa9-a932-af7553c8ad47 | framework B1 | TTF v1.1 | filed 2026-09-21 | status current | Partial - 8 gaps | source Blockworks
Blockworks asset slug (matches Coingecko coin id where noted in SPEC): pumpfun
Saved for research only. Text is the issuer's filing as published by Blockworks; not edited.
-->

# Token Transparency Filing — Pump

- Filing: f5feb498-c152-4aa9-a932-af7553c8ad47
- Filing type: B1
- TTF version: 1.1
- Filed: 2026-09-21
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

Launching a token on Solana previously required contract deployment, upfront capital to seed a liquidity pool, and trust that the creator would not withdraw that liquidity after launch. Pump.fun removes all three requirements. Any user creates a coin through a browser form at zero SOL creation cost, and every coin begins life on a bonding curve that custodies its own liquidity inside the program, so no creator can withdraw it. When a coin's bonding curve reaches its completion threshold the liquidity migrates automatically into a PumpSwap pool and the resulting LP tokens are burned, which permanently removes the liquidity-withdrawal attack that dominated Solana token launches before the platform existed. (Source: [Pump.fun Bonding Curve](https://pump.fun/docs/bonding-curve), [Pump.fun Fees](https://pump.fun/docs/fees), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs))

#### (b) Operational priorities

Pump.fun operates four product lines. The launchpad and its bonding-curve program issue new coins on Solana. PumpSwap is the platform's own constant-product AMM, which receives coins that complete their curve. Terminal is the multichain trading front end acquired with Padre in October 2025 and now covers Solana, Ethereum, Base, and BNB Chain. Livestreaming lets coin creators broadcast to their holders. The company has grown by acquisition, buying Kolscan in July 2025, Padre in October 2025, and Vyper in February 2026. Since 28 April 2026 the company's stated priority for PUMP is the programmatic buyback and burn, which directs 50 percent of net platform revenue into open-market purchases of PUMP that are then destroyed. (Source: [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [PUMP Token](https://pump.fun/pump-token), [Pump.fun Fees](https://pump.fun/docs/fees))

#### (c) High-level project overview

Pump.fun is a token launchpad and trading platform on Solana operated by Baton Corporation Ltd, a private limited company incorporated in England and Wales on 20 March 2023 under company number 14743013. The platform went live in January 2024. Its bonding-curve program at 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P mints each new coin with a fixed supply of 1,000,000,000 tokens and prices trades against synthetic reserves on a constant-product curve. Coins that complete their curve migrate to the PumpSwap AMM at pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA. The native token PUMP launched on 12 July 2025 at mint pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn under the Solana Token-2022 program, with a fixed maximum supply of 1,000,000,000,000 tokens. (Source: [Companies House Filing 14743013](https://find-and-update.company-information.service.gov.uk/company/14743013), [PUMP Token](https://pump.fun/pump-token), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs), [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun))

#### (d) Primary token functions

PUMP performs three functions. It is the asset acquired by the programmatic buyback, which since 28 April 2026 applies 50 percent of net revenue from the bonding curve, PumpSwap, and Terminal to open-market purchases followed by burns, with the 5,000 basis point rate written into the buyback_basis_points field of the onchain Global config account at 4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf. It was the instrument of the July 2025 ICO, through which the company sold 33 percent of maximum supply for $1.32 billion. It is the denomination of platform cashback, which the Global config enables through the is_cashback_enabled flag. PUMP confers no governance rights, no equity, no debt claim, no dividend, and no redemption right over platform revenue or assets, which pump.fun states directly in its own disclosure. (Source: [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [PUMP Token](https://pump.fun/pump-token), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json))

#### (e) Control surface reliance

The PUMP mint carries no live token-level control surface. Its mint authority, freeze authority, and Token-2022 metadata update authority all read null onchain, so no party can issue new PUMP, freeze a holder's balance, or alter the token's onchain metadata. The Token-2022 transfer hook extension points to authority DMdBa812dBW1CHVhmTyUyVcrBnSbZbfoFC7U14k4riH1, which is owned by program 333UA891CYPpAJAthphPT3hg1EkUBLhNFoP9HoWW3nug. That program's programData account at J97GHGFf2Dvf6bAEpkXbZTc4XkXprpqQG63j8dZVJMWK carries a null upgrade authority, and its published source declares an empty module containing no instructions, so no party can ever install a transfer hook on PUMP. The control that does exist sits at the platform layer rather than the token layer. The bonding-curve program and the PumpSwap program share a single upgrade authority at 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8, and the Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF controls 40 administrative instructions including set_params, update_global_authority, update_buyback_config, toggle_mayhem_mode, toggle_cashback_enabled, add_quote_mint, and set_virtual_quote_reserves. Pump.fun has not publicly disclosed the signer composition or approval threshold of either address. (Source: [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn), [Transfer Hook Authority Source](https://github.com/pump-fun/transfer-hook-authority), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [PumpSwap Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_SWAP_README.md))

### 2. Known Project Team

Instructions: For each existing entity: Labs/DevCo (e.g., Founder, CEO, CTO, COO), Foundation (e.g., President, Executive Director, CFO, COO), and DAO / onchain governance leadership (if applicable) list the: (a) full names, (b) official titles, (c) and prior experience of key team members. For any non-existent entity, explicitly mention it does not exist. External links may be included but they will not factor into the score.

| Full Name | Entity | Official Title | Prior Experience |
| --- | --- | --- | --- |
| Noah Bernhard Hugo Tweedale | Labs / DevCo | Founder and Chief Executive Officer, Baton Corporation Ltd | Co-founded Pump.fun and launched the platform in January 2024. Holds between 25 and 50 percent of the shares in Baton Corporation Ltd and more than 75 percent of its voting rights, and is resident in England. Pump.fun has not publicly disclosed his professional history before founding the company. |
| Alon Cohen | Labs / DevCo | Founder and Chief Operating Officer, Baton Corporation Ltd | Co-founded Pump.fun and launched the platform in January 2024. Holds between 25 and 50 percent of the shares in Baton Corporation Ltd and is resident in Germany. Represents the company publicly on token sale terms, airdrop policy, and incident response. Pump.fun has not publicly disclosed his professional history before founding the company. |
| Dylan Kerler | Labs / DevCo | Founder and Chief Technology Officer, Baton Corporation Ltd | Co-founded Pump.fun and launched the platform in January 2024. Holds between 25 and 50 percent of the shares in Baton Corporation Ltd and is resident in England. Pump.fun has not publicly disclosed his professional history before founding the company. |
| (Source: [Class Action Complaint, Case 1:25-cv-00880 (S.D.N.Y.)](https://www.wolfpopper.com/siteFiles/News/PumpFun_Class_Complaint.pdf), [Companies House Filing 14743013](https://find-and-update.company-information.service.gov.uk/company/14743013), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out)) | Labs / DevCo |  |  |
| Pump.fun states that a Pump Foundation exists and that Baton Corporation Ltd is its development company. Pump.fun has not disclosed the foundation's legal name, jurisdiction of incorporation, officers, or directors, so no foundation team members can be identified from public record. The 2 percent of maximum supply labeled "foundation" in the July 2025 allocation is not tied to a named legal entity. The Glass Full Foundation announced on 8 August 2025 is a liquidity program run from wallets labeled by pump.fun, and pump.fun has not stated whether it relates to the Pump Foundation. (Source: [PUMP Token](https://pump.fun/pump-token), [Glass Full Foundation Launch](https://www.theblock.co/post/366124/pump-fun-new-foundation)) | Foundation |  |  |
| Pump.fun does not have a DAO or onchain governance mechanism, so no DAO or onchain governance team members exist. PUMP holders cast no votes, and no proposal, forum, or voting contract governs the platform. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement)) | DAO / Onchain Governance |  |  |

### 3. DAO Structure

Instructions: Provide a structured description of the DAO's governance, powers, and economic rights. If a DAO does not exist, state so. Address the lettered items below. Even if there is no DAO, there must be an answer to (d).
- (a) IP ownership & control — State what IP the DAO owns or controls (e.g., codebases/repos, trademarks/brands). Note any license if relevant.
- (b) Contract/admin powers — List onchain or administrative authorities and limits: pause/upgrade roles (e.g., multisig pause), governance-executor authorities, and the method of authority for each (e.g., veto, majority, super-majority).
- (c) Locked-token rights (conditional) — If locking/staking for additional rights exists, explain the additional rights and what tokenholders can and cannot decide. If no locking mechanism exists, leave absent.
- (d) Value accrual & holder rights — If any, describe the current rights of tokenholders over revenue distribution and the treasury.
- (e) Dissolution authority — State who can dissolve/wind up the DAO and by what mechanism (e.g., onchain vote threshold, board resolution of a legal wrapper).

#### (a) IP ownership & control

Pump.fun does not have a DAO or onchain governance mechanism, so no DAO owns or controls any intellectual property. The platform's terms define Pump IP as all intellectual property owned or licensed by the Pump Entities, and define Pump Entities as Baton Corp., Bracket Ltd., and other affiliated entities behind the Pump Platform and Services. Ownership and control of the brand, the front end, the trademarks, and the program code sit with those companies, and the trademark guidelines reserve the Pump.fun name and marks to the company. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump.fun Trademark Guidelines](https://pump.fun/docs/trademark-guidelines))

#### (b) Contract/admin powers

No DAO holds any contract or administrative power over the Pump.fun programs, because no DAO exists. Every administrative power is held by keys the company controls. The Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF sets fee rates, buyback configuration, quote mints, creator assignment, and feature flags. The upgrade authority 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8 can replace the executable code of both the bonding-curve program and the PumpSwap AMM. The withdraw authority 39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg and the admin set-creator authority UqN2p5bAzBqYdHXcgB6WLtuVrdvmy9JSAtgqZb3CMKw hold further privileged roles. None of these roles is subject to a token holder vote or a timelock. (Source: [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_PROGRAM_README.md), [PumpSwap Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_SWAP_README.md))

#### (c) Locked-token rights (conditional)

(conditional)

No DAO exists, so locked PUMP carries no voting, delegation, or proposal rights at any stage of its vesting. The 330,000,000,000 PUMP allocated to the team and to existing investors sat under a 12-month lockup from the 12 July 2025 TGE and now vests linearly to July 2029, and throughout both the lockup and the vest those tokens confer no governance rights, no staking rights, and no claim on protocol revenue. Unlocked PUMP carries the same absence of rights. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [PUMP July 2026 Unlock](https://insights.unlocks.app/pump-tokenomics-what-the-july-12-2026-insider-cliff-means-for-a-fixed-1t-supply-2/), [PUMP Token](https://pump.fun/pump-token))

#### (d) Value accrual & holder rights

Value accrues to PUMP through supply reduction rather than through any distribution to holders. Since 28 April 2026 an onchain program applies 50 percent of net revenue from the bonding curve, PumpSwap, and Terminal across Solana, Ethereum, Base, and BNB Chain to open-market purchases of PUMP that are burned, with the rate set at 5,000 basis points in the Global config. Pump.fun committed the program for one year from 28 April 2026 ([Pump.fun on X](https://x.com/Pumpfun/status/2049232506143006844)), so the commitment ends in April 2027. The program is not irreversible, because the Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF can change the rate at any time through update_buyback_config with no timelock and no token holder vote, and the upgrade authority 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8 can replace the program code. Pump.fun reports 162.72 billion PUMP purchased and burned under the buyback program, and the onchain supply delta from the original 1,000,000,000,000 maximum supply to the current 837,083,069,757 total supply is 162,916,930,243 PUMP, or 16.29 percent of maximum supply. Holders receive no dividend, no fee share, and no redemption right. Pump.fun states that PUMP does not represent equity, a debt instrument, or any right to revenues, profits, dividends, distributions, or any other cash flow, and that PUMP is not redeemable for platform revenues, assets, or any other property. Pump.fun further states that the buyback program creates no obligation, commitment, or undertaking to purchase PUMP except to the extent that purchases are executed automatically by smart contract code deployed onchain prior to 28 April 2026. (Source: [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [PUMP Token](https://pump.fun/pump-token), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun))

#### (e) Dissolution authority

No DAO exists, so no DAO can be dissolved and no token holder vote can wind down the project. Dissolution authority sits with the shareholders and directors of Baton Corporation Ltd under the laws of England and Wales. Noah Bernhard Hugo Tweedale holds more than 75 percent of the company's voting rights, which is the threshold required to pass a special resolution, so he can resolve to wind up the company without the agreement of the other shareholders. The programs would continue to execute onchain after any corporate dissolution, because onchain code executes without corporate action and the transfer hook authority program is non-upgradeable. The buyback program is not irreversible, because the Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF can change its rate through update_buyback_config with no timelock, the upgrade authority 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8 can replace its code, and Pump.fun's commitment to it ends in April 2027 ([Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json)). (Source: [Companies House Filing 14743013](https://find-and-update.company-information.service.gov.uk/company/14743013), [Class Action Complaint, Case 1:25-cv-00880 (S.D.N.Y.)](https://www.wolfpopper.com/siteFiles/News/PumpFun_Class_Complaint.pdf), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement))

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

Pump.fun states that a Pump Foundation exists and that Baton Corporation Ltd is its development company. Pump.fun has not disclosed the foundation's legal name, its jurisdiction of incorporation, or its date of formation, and no registry record confirming it has been identified. Pump.fun has not stated whether the foundation existed at the 12 July 2025 TGE or what role, if any, it played in the issuance of PUMP. The July 2025 allocation reserves 2 percent of maximum supply under the label "foundation", and pump.fun has not confirmed that the Pump Foundation is the recipient or administrator of that allocation. The Glass Full Foundation announced on 8 August 2025 is a liquidity initiative that deployed 2,022 SOL into ten ecosystem coins on 9 August 2025 from wallets pump.fun labeled itself, and pump.fun disclosed neither an incorporating jurisdiction, nor officers, nor the source of its capital, nor the selection criteria for recipients. (Source: [PUMP Token](https://pump.fun/pump-token), [Glass Full Foundation Launch](https://www.theblock.co/post/366124/pump-fun-new-foundation), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions))

#### (b) IP ownership & control

Pump.fun has not disclosed any intellectual property owned or controlled by the Pump Foundation. All Pump IP is owned or licensed by the Pump Entities, which the terms define as Baton Corp., Bracket Ltd., and other affiliated entities, and the terms name no foundation among them. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump.fun Trademark Guidelines](https://pump.fun/docs/trademark-guidelines))

#### (c) Powers over DAO, treasury, protocol-controlled resources, and token administration

Pump.fun has not disclosed any power held by the Pump Foundation over a DAO, a treasury, a protocol-controlled resource, or a token administration function. No DAO exists. Every treasury and token administration power visible onchain sits with the company through the Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF, the withdraw authority 39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg, and the fee recipient accounts set in the Global config. (Source: [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/FEE_RECIPIENTS.md))

#### (d) Powers over DevCo

Pump.fun describes Baton Corporation Ltd as the development company for the Pump Foundation and has not disclosed what powers the foundation holds over it. The Companies House register records no foundation as a shareholder or as a person with significant control. Control of the company rests with its three founder shareholders, and Noah Bernhard Hugo Tweedale holds more than 75 percent of the voting rights. (Source: [Companies House Filing 14743013](https://find-and-update.company-information.service.gov.uk/company/14743013), [Class Action Complaint, Case 1:25-cv-00880 (S.D.N.Y.)](https://www.wolfpopper.com/siteFiles/News/PumpFun_Class_Complaint.pdf))

#### (e) Contract/admin powers

No address disclosed as a Pump Foundation address holds contract or administrative power over the PUMP mint or the Pump.fun programs. The PUMP mint has null mint, freeze, and metadata update authorities, and every program-level administrative role belongs to company-controlled keys. Pump.fun has not disclosed the signer composition of those keys, so whether the foundation is a signer on either one cannot be determined from public record. (Source: [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json))

#### (f) Current economic arrangements and distribution policies

Pump.fun has not disclosed any economic arrangement or distribution policy operated by the Pump Foundation, and has not disclosed any funding flow between the foundation and Baton Corporation Ltd. Pump.fun has not disclosed a wallet address, a release schedule, or a spending policy for the 2 percent foundation allocation, and has not reported any distribution from it. (Source: [PUMP Token](https://pump.fun/pump-token), [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun))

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

The primary DevCo is Baton Corporation Ltd, a private limited company incorporated in England and Wales on 20 March 2023 under company number 14743013, with its registered office at 82a James Carter Road, Mildenhall, Bury St. Edmunds, England, IP28 7DE, and SIC code 47910. The company is Active on the Companies House register, and its accounts are overdue with the next accounts due on 30 June 2026. Baton Corporation Ltd owns and operates Pump.fun, and pump.fun describes the company as the development company for the Pump Foundation. The platform's terms name a second entity, Bracket Ltd., as a Pump Entity alongside Baton Corp., and pump.fun has not disclosed Bracket Ltd.'s jurisdiction of incorporation. The terms select the law of the British Virgin Islands as governing law and require arbitration in Tortola, British Virgin Islands, under the BVI Arbitration Act 2013 before a single arbitrator in English, with a class action waiver and batching of mass arbitrations at 25 or more claims. (Source: [Companies House Filing 14743013](https://find-and-update.company-information.service.gov.uk/company/14743013), [Class Action Complaint, Case 1:25-cv-00880 (S.D.N.Y.)](https://www.wolfpopper.com/siteFiles/News/PumpFun_Class_Complaint.pdf), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions))

#### (b) IP ownership & control

The Pump Entities own or license all Pump IP, defined in the terms as all intellectual property owned or licensed by the Pump Entities related to the Pump Platform and Services. That covers the Pump.fun brand and marks, the front end, the livestreaming product, Terminal, and the program source. The trademark guidelines reserve the Pump.fun name, logo, and marks to the company and restrict third-party use. The company publishes its program IDLs and integration documentation openly at the pump-fun/pump-public-docs repository and publishes the transfer hook authority program source at pump-fun/transfer-hook-authority, and neither publication transfers ownership of the underlying intellectual property. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump.fun Trademark Guidelines](https://pump.fun/docs/trademark-guidelines), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs), [Transfer Hook Authority Source](https://github.com/pump-fun/transfer-hook-authority))

#### (c) Powers over DAO, treasury, protocol-controlled resources, and token administration

No DAO exists, so the company holds no power over one. The company holds every power over the treasury, the protocol-controlled resources, and token administration. The Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF can change fee rates, rewrite the buyback configuration through update_buyback_config, reassign the seven fee recipients and seven reserved fee recipients, reassign the eight buyback fee recipients, add and remove quote mints, toggle Mayhem Mode and cashback, and transfer its own authority through update_global_authority. The withdraw authority 39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg controls protocol fee withdrawal. The upgrade authority 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8 can replace the code of the bonding-curve program and the PumpSwap AMM. Token administration on the PUMP mint itself is closed, because the mint, freeze, and metadata update authorities are null and cannot be restored. (Source: [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [Fee Recipients Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/FEE_RECIPIENTS.md), [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn))

#### (d) Powers over Foundation

Pump.fun states that Baton Corporation Ltd is the development company for the Pump Foundation. Pump.fun has not disclosed the terms of that relationship, including any development or service agreement, any board seat, any appointment right, or any funding flow in either direction. The company controls the wallets it labeled as Glass Full Foundation wallets and directed their 2,022 SOL deployment on 9 August 2025, and pump.fun has not stated whether the foundation was involved. (Source: [Glass Full Foundation Launch](https://www.theblock.co/post/366124/pump-fun-new-foundation), [PUMP Token](https://pump.fun/pump-token))

#### (e) Contract/admin powers

Baton Corporation Ltd holds the upgrade authority over both core programs and the authority over the Global config account, and the company has not disclosed whether either address is a single keypair or a multisignature vault, nor any approval threshold or timelock. The company holds no administrative power over the PUMP mint, because the mint authority, freeze authority, and Token-2022 metadata update authority are all null onchain. The company also holds no power to install a transfer hook on PUMP, because the transfer hook authority is owned by a non-upgradeable program at 333UA891CYPpAJAthphPT3hg1EkUBLhNFoP9HoWW3nug whose published source contains no instructions. (Source: [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn), [Transfer Hook Authority Source](https://github.com/pump-fun/transfer-hook-authority), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json))

#### (f) Current economic arrangements and distribution policies

The company earns revenue from three fee streams defined in its fee documentation, a protocol fee, a creator fee, and an LP fee. On the bonding curve the Global config sets the protocol fee at 95 basis points and the creator fee at 5 basis points. Coin creation costs 0 SOL and 0 USDC, and the pump.fun front end charges no additional fee. PumpSwap canonical pool fees vary with the SOL-denominated or USDC-denominated market cap of the coin. Creator fees have applied to all coins on the bonding curve and on PumpSwap since 13 May 2025, and USDC pairing has been available to creators since 21 May 2026. Pump.fun states that it can change these fees at any time without notice. Since 28 April 2026 the company directs 50 percent of net revenue, calculated across the bonding curve, PumpSwap, and Terminal on Solana, Base, Ethereum, and BNB Chain, net of referral fees and cashbacks and exclusive of Mayhem Mode, into the programmatic PUMP buyback and burn for a one-year term. The team holds 20 percent of maximum supply under a vesting schedule running to July 2029. Pump.fun has not disclosed dividends, salaries, or any other distribution policy of the company. (Source: [Pump.fun Fees](https://pump.fun/docs/fees), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [PUMP Token](https://pump.fun/pump-token), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement))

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

Pump.fun minted the full maximum supply of 1,000,000,000,000 PUMP at the 12 July 2025 TGE and issued no PUMP after that date. Of the launch supply, 330,000,000,000 PUMP, or 33 percent, was sold through the ICO and delivered to purchasers at TGE. [withheld], giving a market capitalization of $1.86 billion at a price of $0.004684 and a fully diluted valuation of $3.92 billion. [withheld], giving a market capitalization of $2.93 billion at a price of $0.006316 and a fully diluted valuation of $5.24 billion. (Source: [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun), [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out))

#### (b) Recipient categories & use of funds

Pump.fun divided the 1,000,000,000,000 PUMP maximum supply across eight categories. The ICO took 33 percent, community and ecosystem 24 percent, the team 20 percent, existing investors 13 percent, livestream incentives 3 percent, liquidity and exchanges 2.6 percent, the ecosystem fund 2.4 percent, and the foundation 2 percent. The ICO raised $1.32 billion in total, $720 million from the private tranche and $600 million from the public tranche. Pump.fun has not published a line-item budget for the ICO proceeds. The company's disclosed uses of capital since the raise are the acquisitions of Kolscan in July 2025, Padre in October 2025, and Vyper in February 2026, the Glass Full Foundation liquidity deployment of 2,022 SOL on 9 August 2025, and the PUMP buyback and burn program, into which pump.fun reports 162.72 billion PUMP has been purchased and destroyed. (Source: [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [PUMP Token](https://pump.fun/pump-token), [Glass Full Foundation Launch](https://www.theblock.co/post/366124/pump-fun-new-foundation))

#### (c) Initial price per token (if applicable)

The initial price was $0.004 per PUMP in both ICO tranches, which set a fully diluted valuation of $4 billion across the 1,000,000,000,000 token maximum supply. The private tranche sold 180,000,000,000 PUMP at that price for $720 million, and the public tranche sold 150,000,000,000 PUMP at that price for $600 million. (Source: [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [Pump.fun Public Sale at $4B FDV](https://www.coindesk.com/markets/2025/07/12/pumpfun-swiftly-raises-500m-in-public-sale-at-4b-fully-diluted-valuation), [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518))

#### (d) Ticker / market symbol

The ticker is PUMP. The Token-2022 metadata extension on mint pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn records the name "Pump" and the symbol "PUMP" with six decimals, and its update authority is null so the symbol cannot be changed. Hyperliquid lists the asset under the symbol UPUMP against USDC. (Source: [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn), [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun))

#### (e) Total supply & supply regime

The supply regime is fixed and deflationary. Maximum supply is 1,000,000,000,000 PUMP and can never increase, because the mint authority is null onchain and cannot be restored. Total supply has fallen to 837,083,069,757 PUMP as of 28 August 2026, a reduction of 162,916,930,243 PUMP or 16.29 percent of maximum supply. Pump.fun reports 162.72 billion PUMP of that reduction as buyback burns, and the remainder of the supply delta is not attributed to a named program in pump.fun's own reporting. Supply continues to fall for as long as the buyback contract runs, which under the 28 April 2026 commitment is a one-year term applying 5,000 basis points of net revenue. (Source: [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun), [PUMP Token](https://pump.fun/pump-token), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json))

#### (f) Initial vesting / release schedules

ICO purchasers received fully unlocked PUMP at the 12 July 2025 TGE with no cliff and no vest, covering 33 percent of maximum supply. The team allocation of 20 percent and the existing investor allocation of 13 percent, together 330,000,000,000 PUMP, were locked for 12 months from 12 July 2025 and then vest linearly over three years to July 2029. The first cliff released 82,500,000,000 PUMP on 12 July 2026, worth approximately $125 million at the time, split as 50,000,000,000 PUMP to the team and 32,500,000,000 PUMP to existing investors, and leaving 247,500,000,000 PUMP locked. On 15 July 2026 pump.fun distributed 57,279,000,000 PUMP worth approximately $86.49 million across 121 wallets. Linear vesting proceeds at 6,875,000,000 PUMP per month, and the first monthly tranche released on 12 August 2026. Pump.fun has not published release schedules for the community and ecosystem, livestream incentive, liquidity and exchange, ecosystem fund, or foundation allocations. (Source: [PUMP July 2026 Unlock](https://insights.unlocks.app/pump-tokenomics-what-the-july-12-2026-insider-cliff-means-for-a-fixed-1t-supply-2/), [PUMP Vesting Begins](https://www.kucoin.com/news/flash/pump-fun-begins-3-year-token-vesting-after-86m-moves-to-121-wallets), [PUMP 6.875B Unlock](https://cryptobriefing.com/pump-fun-pump-token-unlock-pressure/), [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518))

### 7. Airdrop Process

Instructions: Address each of the following sub-items based on the project's airdrop status. If a sub-item does not apply to the project's situation, state that explicitly.

- (a) Planned but not yet executed airdrop — If the project has planned but not yet airdropped, commit to publishing a recipient wallet list in a public channel and provide it to Blockworks quarterly until the initial TGE airdrop is fully completed. Additionally, generally state the possible target user segments (e.g., "stakers of X," "Aave users") and the allocation method (e.g., proportional to ve-balance or net position).
- (b) Executed airdrop — If the project has already airdropped, point to a per-address source such as CSV/TSV/JSON files, a Dune table, a full Merkle dump, GitHub repo files embedding per-address allocations, or RPC endpoints that expose claim/amount data; explorer links alone do not count. Additionally, clearly state covered user segments (e.g., "stakers of X," "Aave users") and the allocation method (e.g., proportional to ve-balance or net position).
- (c) No airdrop planned or conducted — If the project does not plan to conduct an airdrop for TGE and has never conducted one, state so plainly (e.g., "We have never conducted an airdrop to date and do not plan to execute one").

**Executed airdrop**

No target user segment and no allocation method exist for a TGE airdrop, because no TGE airdrop was conducted or is planned. The one executed distribution covered a single segment, holders of the PADRE token at the 24 October 2025 snapshot, and pump.fun allocated PUMP to that segment in proportion to PADRE holdings at the snapshot. Pump.fun has not published a per-address allocation file, Dune table, Merkle dump, repository file, or RPC endpoint for that distribution. (Source: [PUMP Token](https://pump.fun/pump-token), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions))

**No airdrop planned or conducted**

Pump.fun has never conducted a community airdrop of PUMP and does not plan to execute one. The company said on 9 July 2025 that an airdrop was coming, and Chief Operating Officer Alon Cohen said the following day that no airdrop would happen in the immediate future. No eligibility criteria, snapshot date, allocation formula, or claim process has been published since. The only PUMP distribution the company has executed outside the ICO was compensation to holders of PADRE following the Padre acquisition, which used a snapshot dated 24 October 2025 and a claim window that closed on 30 December 2025. (Source: [PUMP Token](https://pump.fun/pump-token), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out))

## Transactions & Market Structures

### 8. Market Maker Agreements & Deals

Instructions: Projects must disclose all material terms of market-making arrangements that affect token liquidity. If the project has no agreements or deals with market makers, state that explicitly; doing so earns full credit. For each market maker, include in a table:

- (a) **Market maker's name** — the market maker's name;
- (b) **Token allocation or loaned amount** — the token allocation or loaned amount as a percentage of total supply;
- (c) **Duration/term of agreement** — the duration/term of the agreement; and, where applicable,
- (d) **Name of agreement structure** — label the financial vehicle being used in the agreement (i.e. loan, option/call, retainer model) without describing trading strategy or expected outcomes.

If the project has no agreements or deals with market makers, state that explicitly; doing so earns full credit. If no native tokens were loaned or allocated to market makers, state that explicitly; cash/fiat retainers or fees are not required for this item.

Pump.fun has not disclosed any market maker agreement, and no allocation or loan of PUMP to a market maker has been disclosed. No token allocation, loan, option, call, or retainer involving PUMP and a named market maker appears in the company's tokenomics disclosure, its terms, its April 2026 announcement, or its ICO materials. The only public signal is an onchain investigator's report of a 10 PUMP test transfer to a wallet linked to Wintermute around the token launch, which is not an agreement and carries no disclosed terms. (Source: [PUMP Token](https://pump.fun/pump-token), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions))

### 9. CEX / DEX Agreements & Deals

Instructions: Projects must disclose all material terms of centralized or decentralized exchange listings that affect token liquidity. For each listing, include in a table:

- (a) **Exchange name / DEX pool** — the exchange name (and, for DEX, the specific pool/pair);
- (b) **Token allocation for listing** — the token allocation supplied or committed for listing as a percentage of total supply;
- (c) **Term Duration** — the duration/term of any listing lockups, liquidity, or incentive programs; and, where applicable,
- (d) **Native-token listing fees** — whether any listing fees were paid in native tokens, with amounts (tokens or % of supply), recipients, and any vesting or lock terms tied to the partnership.

If the project has no agreements or deals with CEX or DEX, state that explicitly; doing so earns full credit; cash/fiat fee amounts are not required for this item.

- **Exchange Name**: Bybit, Kraken, KuCoin, Bitget, Gate.io, MEXC (ICO distribution venues, 12 July 2025)
  - **Token Allocation Committed**: 150,000,000,000 PUMP, or 15 percent of maximum supply, sold across the six venues in aggregate. Per-venue allocations are not publicly disclosed.
  - **Term Duration**: Single sale event completed 12 July 2025 in 12 minutes. No listing lockup or incentive term is publicly disclosed.
  - **Native Token Listing Fees**: Pump.fun has not disclosed any listing fee paid in PUMP.
- **Exchange Name**: Binance, Binance US, Coinbase Exchange, OKX, Upbit, Bithumb, Gemini, Crypto.com, BingX, Bitrue, Bitvavo, Backpack, Bitkub, Mercado Bitcoin, WhiteBIT, Bybit EU (secondary spot listings)
  - **Token Allocation Committed**: Pump.fun has not disclosed any token allocation committed to these listings.
  - **Term Duration**: Pump.fun has not disclosed any listing lockup, liquidity, or incentive term.
  - **Native Token Listing Fees**: Pump.fun has not disclosed any listing fee paid in PUMP.
- **Exchange Name**: Hyperliquid (UPUMP/USDC)
  - **Token Allocation Committed**: Pump.fun has not disclosed any token allocation committed to this listing.
  - **Term Duration**: Pump.fun has not disclosed any listing lockup, liquidity, or incentive term.
  - **Native Token Listing Fees**: Pump.fun has not disclosed any listing fee paid in PUMP.
- **Exchange Name**: PumpSwap, Meteora, Orca, Raydium CLMM, Byreal, PancakeSwap V3 (Solana) (DEX pools)
  - **Token Allocation Committed**: Pump.fun has not disclosed the PUMP committed to any specific pool. The 2.6 percent of maximum supply allocated to liquidity and exchanges covers both centralized and decentralized venues.
  - **Term Duration**: No lockup or incentive term is publicly disclosed for any pool.
  - **Native Token Listing Fees**: No listing fee applies.
- **Exchange Name**: Pump.fun distributed the public ICO tranche through six centralized exchanges on 12 July 2025 and PUMP has since been listed on a wide set of venues.

  (Source: [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518))
  - **Token Allocation Committed**: Pump.fun allocated 2.6 percent of maximum supply, or 26,000,000,000 PUMP, to the combined liquidity and exchanges category, and sold a further 15 percent of maximum supply through the six ICO venues. Pump.fun has not disclosed how the 2.6 percent liquidity and exchanges allocation was divided between individual centralized exchanges and decentralized pools. (Source: [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out))
  - **Term Duration**: The ICO distribution was a single event that opened and sold out within 12 minutes on 12 July 2025, and ICO tokens carried no lockup. Pump.fun has not disclosed any listing lockup, liquidity commitment period, or exchange incentive program term for PUMP on any venue. (Source: [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [Pump.fun Public Sale at $4B FDV](https://www.coindesk.com/markets/2025/07/12/pumpfun-swiftly-raises-500m-in-public-sale-at-4b-fully-diluted-valuation))
  - **Native Token Listing Fees**: Pump.fun has not disclosed any listing fee paid in PUMP to any centralized or decentralized venue, and has not disclosed any recipient, vesting term, or lock term tied to an exchange partnership. (Source: [PUMP Token](https://pump.fun/pump-token), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions))

## Financial Disclosures & Risks

### 10. Prior Token Sales & Fundraising

Instructions: Disclose all prior token sales by the Project — including fundraising rounds, any material OTC sales to investors, and any discounted market-maker sales. For each sale, provide:

- (a) Series Name
- (b) Early-Stage Investment Instrument used (i.e. SAFT, STAMP, SAFE, SAFE+Token Warrant, etc.)
- (c) Date of sale (at least month & year)
- (d) Number of tokens sold (or % of total supply)
- (e) Vesting schedule

If no prior sales occurred, state that explicitly (e.g., "No prior fundraising, OTC, or discounted MM sales have occurred.").

- **Series Name**: PUMP ICO, private tranche, direct token sale
  - **Date Of Sale**: July 2025, in the week preceding 12 July 2025
  - **Number of tokens sold**: 180,000,000,000 PUMP, 18 percent of maximum supply, at $0.004 for $720 million
  - **Vesting Schedule**: Fully unlocked at the 12 July 2025 TGE. No cliff and no vest.
- **Series Name**: PUMP ICO, public tranche, direct token sale
  - **Date Of Sale**: 12 July 2025
  - **Number of tokens sold**: 150,000,000,000 PUMP, 15 percent of maximum supply, at $0.004 for $600 million
  - **Vesting Schedule**: Fully unlocked at the 12 July 2025 TGE. No cliff and no vest.
- **Series Name**: Existing investor allocation, pre-ICO equity investors
  - **Date Of Sale**: Allocated at the 12 July 2025 TGE
  - **Number of tokens sold**: 130,000,000,000 PUMP, 13 percent of maximum supply
  - **Vesting Schedule**: 12-month lockup from 12 July 2025, then three-year linear vest to July 2029. Cliff of 32,500,000,000 PUMP released 12 July 2026.

(Source: [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [Pump.fun Public Sale at $4B FDV](https://www.coindesk.com/markets/2025/07/12/pumpfun-swiftly-raises-500m-in-public-sale-at-4b-fully-diluted-valuation), [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518), [PUMP July 2026 Unlock](https://insights.unlocks.app/pump-tokenomics-what-the-july-12-2026-insider-cliff-means-for-a-fixed-1t-supply-2/))

Pump.fun raised equity from Alliance DAO, Big Brain Holdings, 6th Man Ventures, D1 Ventures, Delphi Ventures, Formulate Ventures, Lattice Capital, and Tioga Capital before the token launch, and those investors received the 13 percent existing investor allocation at TGE. Pump.fun has not disclosed the instrument used in those rounds, the amounts raised, or the valuations. Pump.fun has not conducted any OTC token sale or discounted market maker sale, and the company excluded residents of the United States and the United Kingdom from the public ICO tranche. A third party listed a $15 million secondary equity stake in the company on SecondLane at a $1.5 billion valuation, which was a shareholder sale rather than a sale by the project. (Source: [Pump.Fun Company Profile](https://pitchbook.com/profiles/company/593602-12), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [PUMP Tokenomics Announcement](https://x.com/WuBlockchain/status/1942954847332192518))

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

**Incident 1. Bonding curve withdraw authority abuse, 16 May 2024**

The attack ran on 16 May 2024 over roughly 100 minutes and affected the Pump.fun bonding-curve program on Solana. The PUMP token did not exist at the time, and no PUMP holder was affected. (Source: [Pump.fun Bonding Curve Exploit](https://www.coindesk.com/business/2024/05/16/solana-meme-coin-factory-pumpfun-compromised-by-bonding-curve-exploit), [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit))

**Incident 2. X account compromise, 26 February 2025**

The compromise occurred on 26 February 2025 and affected the @pumpdotfun account on X. No Pump.fun program, contract, or wallet on Solana was affected. (Source: [Pump.fun X Account Compromise](https://www.theblock.co/news/business/2025-02-26-pump-funs-x-account-hacked-to-promote-fraudulent-tokens-343515), [Pump.fun X Account Hack Advisory](https://www.bleepingcomputer.com/news/security/pumpfun-x-account-hacked-to-promote-scam-governance-token/))

**Incident 3. Instagram account compromise, April 2026**

The compromise was disclosed on 19 April 2026 and affected the official Pump.fun Instagram account. No Pump.fun program, contract, or wallet was affected. (Source: [Pump.fun Instagram Account Compromise](https://www.cryptotimes.io/2026/04/19/pump-fun-instagram-account-hacked-platforms-remain-safe/))

#### (b) Exploit vector summary

**Incident 1. Bonding curve withdraw authority abuse, 16 May 2024**

A former Pump.fun employee retained access to the withdraw authority on the bonding-curve program. The attacker borrowed SOL through flash loans from a Solana lending protocol, used the borrowed SOL to buy coins up to the 100 percent completion point of their bonding curves, used the retained withdraw authority to take the resulting curve liquidity, and repaid the flash loans from the proceeds. The vector was insider key access combined with flash loan capital rather than a flaw in the curve mathematics. (Source: [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit), [Pump.fun Bonding Curve Exploit](https://www.coindesk.com/business/2024/05/16/solana-meme-coin-factory-pumpfun-compromised-by-bonding-curve-exploit))

**Incident 2. X account compromise, 26 February 2025**

An external party gained control of the Pump.fun X account and posted a Solana contract address for a fraudulent token described as the official Pump.fun governance token, alongside further fraudulent tokens named HACKED, hackeddotfun, and GPT-4.5. Onchain investigator ZachXBT linked the compromise to the earlier Jupiter DAO and DogWifCoin account compromises and attributed the access to social engineering of the X platform rather than to a failure by the Pump.fun team. Pump.fun stated that it received no email, password, delegation, or two-factor authentication change confirmations. (Source: [Pump.fun X Account Compromise](https://www.theblock.co/news/business/2025-02-26-pump-funs-x-account-hacked-to-promote-fraudulent-tokens-343515), [Pump.fun X Account Hack Advisory](https://www.bleepingcomputer.com/news/security/pumpfun-x-account-hacked-to-promote-scam-governance-token/))

**Incident 3. Instagram account compromise, April 2026**

An external party gained control of the Pump.fun Instagram account and posted content from it. Pump.fun has not disclosed the access vector. (Source: [Pump.fun Instagram Account Compromise](https://www.cryptotimes.io/2026/04/19/pump-fun-instagram-account-hacked-platforms-remain-safe/))

#### (c) Quantified impact

**Incident 1. Bonding curve withdraw authority abuse, 16 May 2024**

The attacker took approximately 12,300 SOL, worth about $1.9 million at the time, from roughly $45 million of liquidity held in Pump.fun bonding curve contracts. The attacker then airdropped the proceeds to unrelated wallets rather than retaining them. (Source: [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit), [Pump.fun Bonding Curve Exploit](https://www.coindesk.com/business/2024/05/16/solana-meme-coin-factory-pumpfun-compromised-by-bonding-curve-exploit))

**Incident 2. X account compromise, 26 February 2025**

No protocol funds and no user balances were lost. The fraudulent governance token reached a market capitalization of approximately $5 million before collapsing, and losses fell on buyers of that token rather than on Pump.fun or its users. (Source: [Pump.fun X Account Compromise](https://www.theblock.co/news/business/2025-02-26-pump-funs-x-account-hacked-to-promote-fraudulent-tokens-343515), [Pump.fun X Account Hack Advisory](https://www.bleepingcomputer.com/news/security/pumpfun-x-account-hacked-to-promote-scam-governance-token/))

**Incident 3. Instagram account compromise, April 2026**

No loss of protocol funds and no loss of user assets occurred. Pump.fun confirmed that its platforms remained safe and that all user assets on the platform were unaffected. (Source: [Pump.fun Instagram Account Compromise](https://www.cryptotimes.io/2026/04/19/pump-fun-instagram-account-hacked-platforms-remain-safe/))

#### (d) Remediation/response taken

**Incident 1. Bonding curve withdraw authority abuse, 16 May 2024**

Pump.fun paused trading, revoked the compromised access, upgraded the bonding-curve contracts so no further funds could be withdrawn, migrated to the new contracts, and committed that affected users would recover 100 percent or more of the liquidity in their coins at the time of the attack. (Source: [Pump.fun Bonding Curve Exploit](https://www.coindesk.com/business/2024/05/16/solana-meme-coin-factory-pumpfun-compromised-by-bonding-curve-exploit), [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit))

**Incident 2. X account compromise, 26 February 2025**

Pump.fun warned users through its Telegram channel not to interact with the compromised account, with Chief Operating Officer Alon Cohen issuing the warning publicly, and regained full control of the account the same day. (Source: [Pump.fun X Account Compromise](https://www.theblock.co/news/business/2025-02-26-pump-funs-x-account-hacked-to-promote-fraudulent-tokens-343515), [Pump.fun X Account Hack Advisory](https://www.bleepingcomputer.com/news/security/pumpfun-x-account-hacked-to-promote-scam-governance-token/))

**Incident 3. Instagram account compromise, April 2026**

Pump.fun instructed users not to trust any post made from the official Instagram account until the compromise was resolved and directed users to its verified official channels for further updates. (Source: [Pump.fun Instagram Account Compromise](https://www.cryptotimes.io/2026/04/19/pump-fun-instagram-account-hacked-platforms-remain-safe/))

#### (e) Current status

**Incident 1. Bonding curve withdraw authority abuse, 16 May 2024**

Resolved. Pump.fun restored trading on the migrated contracts, the remaining protocol liquidity was confirmed safe, and the attacker publicly self-identified as Jarett Dunn under the handle STACCoverflow. The current programs no longer expose the withdraw path used in the attack. (Source: [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit), [Pump.fun Bonding Curve Exploit](https://www.coindesk.com/business/2024/05/16/solana-meme-coin-factory-pumpfun-compromised-by-bonding-curve-exploit), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_PROGRAM_README.md))

**Incident 2. X account compromise, 26 February 2025**

Resolved. Pump.fun recovered the account on 26 February 2025 and the fraudulent posts were removed. (Source: [Pump.fun X Account Compromise](https://www.theblock.co/news/business/2025-02-26-pump-funs-x-account-hacked-to-promote-fraudulent-tokens-343515))

**Incident 3. Instagram account compromise, April 2026**

Resolved. Pump.fun confirmed that its platforms and user assets remained safe throughout, and the account is under company control. (Source: [Pump.fun Instagram Account Compromise](https://www.cryptotimes.io/2026/04/19/pump-fun-instagram-account-hacked-platforms-remain-safe/))

#### (f) References (optional)

**Incident 1. Bonding curve withdraw authority abuse, 16 May 2024**

Contemporaneous reporting on the incident is available from CoinDesk and The Block. (Source: [Pump.fun Bonding Curve Exploit](https://www.coindesk.com/business/2024/05/16/solana-meme-coin-factory-pumpfun-compromised-by-bonding-curve-exploit), [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit))

**Incident 2. X account compromise, 26 February 2025**

Contemporaneous reporting on the incident is available from The Block and BleepingComputer. (Source: [Pump.fun X Account Compromise](https://www.theblock.co/news/business/2025-02-26-pump-funs-x-account-hacked-to-promote-fraudulent-tokens-343515), [Pump.fun X Account Hack Advisory](https://www.bleepingcomputer.com/news/security/pumpfun-x-account-hacked-to-promote-scam-governance-token/))

**Incident 3. Instagram account compromise, April 2026**

Contemporaneous reporting on the incident is available from The Crypto Times. (Source: [Pump.fun Instagram Account Compromise](https://www.cryptotimes.io/2026/04/19/pump-fun-instagram-account-hacked-platforms-remain-safe/))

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

**Impact of Regulatory Change on TGE and Listings**

The TGE completed on 12 July 2025 and all ICO tokens were delivered at that date, so no future regulatory change can prevent token delivery to ICO purchasers. Regulatory change can still remove PUMP from trading venues. Pump.fun excluded residents of the United States and the United Kingdom from the public ICO tranche, and its own April 2026 buyback communication states that it is not directed at, or intended for use by, persons in the United Kingdom, which shows the company already treats those markets as restricted. PUMP now trades on more than twenty centralized exchanges across many jurisdictions, and each of those venues can delist PUMP unilaterally in response to a licensing requirement, an enforcement action, or a change in the classification of the token in its market. A determination by a securities regulator that the July 2025 ICO constituted an unregistered securities offering would create delisting pressure across the venues that distributed it. (Source: [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out), [PUMP on CoinGecko](https://www.coingecko.com/en/coins/pump-fun), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions))

**Entity-Level Regulatory Impact**

Baton Corporation Ltd is a single operating company incorporated in England and Wales. Pump.fun states that a Pump Foundation exists with the company as its development company, and has disclosed no legal name, jurisdiction, officers, or assets for it, so no disclosed entity stands ready to absorb regulatory pressure or to continue the project independently of the company. No DAO exists. Concentration is severe at both the corporate and the key level. Three founders hold all the shares, one founder holds more than 75 percent of the voting rights, and the same company controls the upgrade authority over the bonding-curve program and the PumpSwap AMM and the authority over the Global config account. An enforcement action, a licensing requirement, or a court order against Baton Corporation Ltd therefore reaches the entire project. The company faces a consolidated putative class action in the United States District Court for the Southern District of New York, Aguilar v. Baton Corporation Ltd, case number 1:25-cv-00880, filed 30 January 2025 and consolidated with case 1:25-cv-00490 before Judge Colleen McMahon. The second amended consolidated complaint, filed 7 January 2026, names the company, its three founders, Solana Labs, Inc., the Solana Foundation, individual Solana executives, and 25 anonymous key opinion leader defendants, and asserts federal securities claims alongside claims under the Racketeer Influenced and Corrupt Organizations Act. The defendants moved to dismiss the second amended complaint in March 2026, arguing that it fails to establish jurisdiction and fails to demonstrate that the tokens at issue are securities. Company filings compound the exposure, because the Companies House record shows the company's accounts are overdue with the next accounts due on 30 June 2026. The company also structures its user relationship under British Virgin Islands law with mandatory arbitration in Tortola and a class action waiver, and a court that declines to enforce that clause would expose the company to collective proceedings it has contracted to avoid. (Source: [Companies House Filing 14743013](https://find-and-update.company-information.service.gov.uk/company/14743013), [Aguilar v. Baton Docket](https://www.courtlistener.com/docket/69593359/aguilar-v-baton-corporation-ltd-dba-pumpfun/), [Burwick Law Case Page](https://www.burwick.law/active-cases/pump-fun-and-solana-rico-lawsuit-aguilar-v-baton-corporation), [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json))

**Tokenholder Tax Treatment**

Pump.fun publishes no tax guidance for PUMP holders, and the tax treatment of the token is unsettled in most jurisdictions. Tax authorities differ on whether acquiring PUMP in the ICO, receiving vested PUMP, disposing of PUMP, or receiving platform cashback denominated in PUMP creates a taxable event, and on whether gains are treated as income or as capital. The buyback and burn mechanism creates a further open question, because it raises the value of remaining tokens without any distribution to holders, and jurisdictions treat that pattern inconsistently. Tokenholders are solely responsible for determining and meeting their own tax obligations in their own jurisdictions, and should obtain independent tax advice rather than relying on this filing or on any Pump.fun material. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [PUMP Token](https://pump.fun/pump-token))

**Jurisdictional & User Access Restrictions**

Pump.fun prohibits access by residents of Russia, Cuba, Iran, North Korea, and Syria, and by any person identified as sanctioned under measures prescribed by the United States of America, the United Kingdom, the European Union, or the United Nations, including persons on the sanctions lists maintained by the United States Office of Foreign Assets Control. The terms further prohibit the use of VPNs, proxies, geolocation spoofing, burner identities, linked social accounts, or other technical means to evade jurisdictional, sanctions, fraud, or platform-integrity controls. Pump.fun excluded residents of the United States and the United Kingdom from the July 2025 public ICO tranche, and its April 2026 buyback communication is expressly not directed at persons in the United Kingdom. Users who breach these restrictions risk losing access to their accounts and to any assets held through the platform, and users in permitted jurisdictions risk losing access if their jurisdiction is added to the restricted list. The project carries the mirror risk, because access controls that rely on residency declarations and IP geolocation are evaded in practice, and the company remains exposed to sanctions and licensing liability for users who evade them. (Source: [Pump.fun Terms and Conditions](https://pump.fun/docs/terms-and-conditions), [Pump.fun Privacy Policy](https://pump.fun/docs/privacy-policy), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [Pump.fun ICO Result](https://www.theblock.co/post/362320/pump-fun-raises-500-million-in-12-minutes-as-pump-tokens-fully-sell-out))

#### (b) Protocol, Technology & Security Risks

**Bugs and Design Flaws**

The Pump.fun programs custody user funds directly. The bonding-curve program holds the SOL and USDC paid into every incomplete curve, and the PumpSwap AMM holds the reserves of every graduated pool, so a pricing, accounting, or authorization defect in either program puts those balances at risk. The May 2024 incident demonstrated this concretely, because a privileged withdraw path combined with flash loan capital drained roughly $1.9 million from bonding curve liquidity. The upgrade surface is the largest current risk. A single authority at 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8 can replace the executable code of both programs at any time with no timelock and no token holder veto, so a compromise of that key converts into total loss of custodied funds. The Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF presents a parallel risk, because it can reassign fee recipients and buyback fee recipients and rewrite the buyback configuration. The platform's multichain expansion into Ethereum, Base, and BNB Chain through Terminal adds cross-chain execution surface beyond the audited Solana programs. Recent protocol changes add further surface, including the virtual_quote_reserves field appended to the PumpSwap Pool account and the new buy_v2, sell_v2, and buy_exact_quote_in_v2 instructions, and integrators that price against raw vault balances rather than effective quote reserves will misquote pools that later carry a non-zero virtual reserve. The PUMP token itself carries materially less risk, because its mint, freeze, and metadata update authorities are null and its transfer hook can never be set. (Source: [Pump Program Docs](https://github.com/pump-fun/pump-public-docs), [PumpSwap Docs](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_SWAP_README.md), [Pump.fun Flash Loan Exploit](https://www.theblock.co/post/294959/solana-token-launcher-pump-fun-suffers-flash-loan-exploit), [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn))

**Security Measures & Their Limitations**

Pump.fun's disclosed security measures are architectural rather than procedural. The company removed the token-level control surface on PUMP by setting the mint, freeze, and metadata update authorities to null, and it permanently closed the transfer hook surface by assigning the hook authority to a non-upgradeable program at 333UA891CYPpAJAthphPT3hg1EkUBLhNFoP9HoWW3nug whose published source contains no instructions. The company enforces the buyback rate onchain through the buyback_basis_points field rather than by policy. It burns LP tokens on migration from the bonding curve to PumpSwap so migrated liquidity cannot be withdrawn. It publishes its program IDLs and integration documentation openly for independent review. After the May 2024 incident it revoked the compromised access and migrated contracts. Pump.fun has not published a security audit report for the bonding-curve program, the PumpSwap AMM, the fee program, or the buyback contract, and operates no public bug bounty program. These measures do not address the largest residual risks. Null token authorities do nothing to protect funds custodied by the programs. Open IDLs are not an audit, because they document interfaces rather than verifying implementation. Neither an audit nor a bounty would constrain the live upgrade authority, which can replace program code after any review. Every historical Pump.fun incident to date originated in credential control rather than in contract logic, covering an insider key in May 2024, an X account in February 2025, and an Instagram account in April 2026, and audits and formal verification do not detect that class of failure. (Source: [PUMP on Solscan](https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn), [Transfer Hook Authority Source](https://github.com/pump-fun/transfer-hook-authority), [Pump Program Docs](https://github.com/pump-fun/pump-public-docs), [Pump.fun Bonding Curve](https://pump.fun/docs/bonding-curve))

#### (c) Token Economics, Unlocks & Incentive Risks

**Critical Economic Assumptions**

PUMP's economics rest on one assumption above all others, that Pump.fun continues to generate substantial trading fee revenue. The token has no staking yield, no governance utility, no fee share, and no redemption right, so demand rests entirely on the buyback bid and on expectations of its continuation. That bid scales linearly with revenue, and Pump.fun's revenue is a direct function of memecoin trading volume, which is the most cyclical activity in crypto. Pump.fun's own history demonstrates the range, because daily revenue fell from more than $7 million at the January 2025 peak to roughly $200,000 by August 2025, a decline of more than 97 percent within seven months. The buyback carries a defined one-year term from 28 April 2026, so the mechanism expires in April 2027 unless the company renews it, and the company has made no commitment to renew. The company states directly that PUMP carries no right to revenues, profits, dividends, distributions, or any other cash flow, and that the buyback creates no obligation to purchase PUMP beyond what the deployed contract executes automatically. The second assumption is competitive, because Pump.fun's fee revenue depends on retaining launchpad market share against rival platforms on Solana and on the EVM chains Terminal now covers. If either assumption fails the burn rate falls toward zero, supply reduction stops, and PUMP retains no other source of value accrual. (Source: [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [PUMP Token](https://pump.fun/pump-token), [Glass Full Foundation Launch](https://www.theblock.co/post/366124/pump-fun-new-foundation), [Pump.fun Fees](https://pump.fun/docs/fees))

**Governance Control over Monetary Policy & Rewards**

Token holders exercise no control over monetary policy or rewards, because no DAO and no onchain governance mechanism exists. Pump.fun controls every parameter unilaterally through company-held keys. The Global config authority FFWtrEQ4B4PKQoVuHYzZq8FabGkVatYzDpEVHsK5rrhF can call set_params to change the 95 basis point protocol fee and the 5 basis point creator fee, update_buyback_config to change the buyback configuration, set_reserved_fee_recipients and the fee recipient setters to redirect where fees accrue, toggle_cashback_enabled to switch off cashback, toggle_mayhem_mode, add_quote_mint and remove_quote_mint to change accepted quote assets, and update_global_authority to transfer the role itself. The upgrade authority 7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8 can replace both programs outright. None of these actions requires a vote, a timelock, or notice, and the fee documentation states that Pump.fun can change fees at any time without notice. The 5,000 basis point buyback rate is the one parameter Pump.fun has publicly committed to hold, but no onchain mechanism enforces that commitment, because update_buyback_config can change the rate with no timelock, and the commitment ends in April 2027. Supply overhang compounds the exposure, because 247,500,000,000 PUMP allocated to the team and existing investors remains locked and vests at 6,875,000,000 PUMP per month until July 2029, which is a continuing source of sell pressure that token holders cannot influence and that exceeds the monthly burn at low revenue levels. Pump.fun has not disclosed the signer composition or approval threshold of either administrative key, so holders cannot assess how many parties would need to act to change any of these terms. (Source: [Pump Program IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json), [Pump.fun Fees](https://pump.fun/docs/fees), [Pump.fun April 28 Announcement](https://pump.fun/docs/april-28-announcement), [PUMP July 2026 Unlock](https://insights.unlocks.app/pump-tokenomics-what-the-july-12-2026-insider-cliff-means-for-a-fixed-1t-supply-2/))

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
| pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn | Solana | Direct token issuance | native-token | https://solscan.io/token/pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn |

## Attribution

This Token Transparency Filing is provided for general informational purposes only and does not verify or warrant the accuracy of individual answers.