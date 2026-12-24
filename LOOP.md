# Jett Optics augment loop

Draft only. **Nothing is live until Josh says LIVE.** This public template does not take payments, mint NFTs, or broadcast swaps.

## Flow

1. A buyer pays USDC on the AgenC marketplace for a small paid utility.
2. The seller bot wallet receives USDC.
3. With Josh's manual yes each time, part of that USDC is swapped to JTX on Jupiter.
4. JTX mints or buys an augment NFT.
5. Holding that NFT unlocks the augment: a signed copy of a builder's agent.

The real augment bundle stays off-chain on IPFS or Arweave. The NFT metadata carries the bundle SHA-256. The loader recomputes the hash and refuses to run on a mismatch, the same pattern AgenC's BROK model uses with a fingerprint.

```mermaid
flowchart TD
  buyer[Buyer pays USDC on AgenC marketplace]
  seller[Seller bot wallet receives USDC]
  josh{Josh manual yes?}
  quote[Dry-run Jupiter quote USDC to JTX]
  swap[Swap part of USDC to JTX]
  nft[Mint or buy augment NFT with JTX]
  hold[Holder signs wallet challenge]
  check[Verify signature and NFT ownership]
  hash[Recompute bundle SHA-256]
  unlock[Unlock signed augment bundle]
  refuse[Refuse]

  buyer --> seller --> josh
  josh -->|no| quote
  josh -->|yes and LIVE| swap --> nft --> hold --> check
  check -->|holds NFT| hash
  check -->|no| refuse
  hash -->|match| unlock
  hash -->|mismatch| refuse
```

Until LIVE, step 3 stops at a printed Jupiter quote. `--confirm` alone is not enough.

## Pieces in this repo

| Piece | Path |
|---|---|
| Metadata spec | `docs/augment-nft-metadata.md` |
| Hash + metadata tooling | `src/metadata.js`, `src/loader.js`, `scripts/build-metadata.js`, `scripts/verify-bundle.js` |
| Holder-gated unlock | `src/unlock.js`, `scripts/unlock.js` |
| Dry-run USDC to JTX quote | `src/swap.js`, `scripts/swap-usdc-jtx.js`, `config/loop.json` |

## Unlock

1. Issue a short-lived challenge for a wallet and NFT id.
2. The caller signs that challenge with the holder wallet.
3. The checker verifies the signature, then checks that the wallet holds the augment NFT.
4. The loader recomputes the bundle SHA-256. A mismatch refuses the unlock.

No secrets go in NFT metadata.

```bash
node scripts/unlock.js --wallet <pubkey> --nft <asset> --issue-challenge
```

Ownership in the CLI is an explicit `--owns-nft yes` stand-in for a later RPC/DAS check. Tests inject the ownership function.

## Swap dry-run

```bash
# Quote only. Default.
node scripts/swap-usdc-jtx.js --amount 1000000

# Still refuses to execute until Josh says LIVE.
JETT_LOOP_LIVE=LIVE node scripts/swap-usdc-jtx.js --amount 1000000 --confirm
```

Rules:

- Dry-run is the default. The script quotes Jupiter `GET /swap/v2/order` without a taker, so no transaction is built.
- `--confirm` is required before any later execution path is even considered.
- The signer is read from `JETT_SWAP_SIGNER` only. No keys in the repo.
- `jtxMint` in `config/loop.json` is `TODO_JOSH_SET_JTX_MINT`. Do not guess the mint.
- This template still does not broadcast a swap after LIVE. A later change needs Josh's OK.

## Open decisions

- **JTX mint:** Josh must set the real mint. This repo leaves a TODO.
- **NFT standard:** Metaplex Core is the recommended default for cost and simple ownership. Compressed NFTs remain an option if volume grows.
- **Prices:** AgenC utility price, JTX amount for mint or buy, and the USDC portion to swap are unset TODOs.

## Payments stance

The Grok Bot template still says: do not take payments, process cards, or handle billing. This loop stays dry-run until Josh says LIVE.
