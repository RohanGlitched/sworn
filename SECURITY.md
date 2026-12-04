# Security and publication notes

## Reporting a problem

Open an issue on this repository, or write to the address on the site's About page. Do not post a held claim, a ruling hash or a private key in a public issue.

## What the public repository and site carry

- **Held claims.** A claim whose ruling asks an issuer for an explanation is held for a hand check and 48 hours' notice. Nothing public carries its id, rule, ruling hash or text: not the site, the API, the feed, the seals, the log or this repository. Its seal leaf is published as a hash only.
- **Public claim ids.** Every public page, API answer, seal and file in `data/public` names a claim as `<slug>-<6 hex>`, an HMAC of the internal id under a private salt (`state/public-id-salt.json`). The internal `<slug>-c<n>` ids stay in the private state area, so a gap in a public list does not show where a held claim sits.
- **The committed snapshot** (`data/public`) is output only, written by `scripts/publish-snapshot.ts` from the bucket's public area. `scripts/check-held-leaks.ts` fails if any committed file holds a held id, a held ruling hash or an internal-style claim id, and refuses to run on an empty held list.
- **Secrets.** Keys and salts live in the worker's state area and the host's environment, never in the repository.

## Residuals

- **Old commits.** History was rewritten on 4 Dec 2026 to remove every held claim id, held ruling hash and held claim text. Old commits still show sequential internal ids (`<slug>-c<n>`) for claims that are public today. They carry no held content.
- **Devnet memos.** Notice and withdrawal memos on Solana devnet carry the ruling hash and are immutable. A notice number can be matched to a sealed leaf hash, not to a claim id.
- **Filing text.** A held claim's quote is the issuer's own public wording, so it can appear as filing text on the filing page. No id, rule, ruling or hash ties it to a held claim.
