# Augment NFT metadata spec

Status: draft. Nothing here is live until Josh says LIVE.

## Standard

Recommended default: **Metaplex Core**.

Research notes:

- Core stores one asset account and costs about 0.003 SOL per mint, versus about 0.022 SOL for Token Metadata.
- Core assets are indexed by DAS, so a holder check can read the owner from the asset account.
- Compressed NFTs are cheaper at very large volume, but they need a Merkle tree, DAS proofs, and a more complex ownership check. That stays an open decision if mint volume grows.

This public template does not mint on-chain. It specifies metadata, hashes the off-chain bundle, and verifies the fingerprint before load.

## What stays off-chain

The augment bundle is a signed copy of a builder's agent. It lives on IPFS or Arweave. The NFT does not carry the bundle, a key, or any other secret.

## Metadata JSON

```json
{
  "name": "Example Augment",
  "description": "Signed copy of a builder agent. Bundle stays off-chain.",
  "image": "ipfs://example-image",
  "properties": {
    "category": "augment",
    "files": [{ "uri": "ipfs://example-image", "type": "image/png" }]
  },
  "attributes": [
    { "trait_type": "standard", "value": "jett-augment-v1" },
    { "trait_type": "augment_id", "value": "example-augment" },
    { "trait_type": "bundle_uri", "value": "ipfs://example-bundle" },
    { "trait_type": "bundle_sha256", "value": "<64 lowercase hex chars>" },
    { "trait_type": "nft_standard", "value": "metaplex-core" }
  ]
}
```

Required traits:

| Trait | Meaning |
|---|---|
| `standard` | Must be `jett-augment-v1` |
| `augment_id` | Public augment identifier |
| `bundle_uri` | IPFS or Arweave URI of the off-chain bundle |
| `bundle_sha256` | SHA-256 of the exact bundle bytes |
| `nft_standard` | `metaplex-core` unless Josh later chooses compressed NFTs |

Optional Core Attributes plugin: the same `bundle_sha256` can be stored on-chain so a loader does not have to trust a mutable JSON file alone.

## Fingerprint check

This is the same pattern AgenC's BROK model uses: a manifest lists the SHA-256 of each piece, and the loader recomputes every hash and refuses to run on a mismatch.

1. Read `bundle_sha256` from metadata.
2. Fetch the bundle from `bundle_uri`.
3. Recompute SHA-256 over the fetched bytes.
4. If the hashes differ, refuse to load or run the augment.

Build and verify:

```bash
node scripts/build-metadata.js --bundle ./bundle.bin --name "Example Augment" --bundle-uri ipfs://example-bundle --augment-id example-augment --out metadata.json
node scripts/verify-bundle.js --metadata metadata.json --bundle ./bundle.bin
```

## Secrets

Metadata is public. Do not put API keys, wallet secrets, unlock tokens, or private bundle contents in attributes, description, or files.
