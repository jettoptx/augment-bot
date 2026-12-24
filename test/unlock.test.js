import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAugmentMetadata } from "../src/metadata.js";
import { createChallenge, unlockAugment } from "../src/unlock.js";
import { makeSolanaKeypair, SAMPLE_BUNDLE } from "./helpers.js";

const NFT_ID = "CoreAsset111111111111111111111111111111111";

function metadata() {
  return buildAugmentMetadata({
    name: "Example Augment",
    description: "Signed copy of a builder agent.",
    imageUri: "ipfs://example-image",
    bundleUri: "ipfs://example-bundle",
    bundleBytes: SAMPLE_BUNDLE,
    augmentId: "example-augment",
  });
}

describe("holder-gated unlock", () => {
  it("unlocks after a valid wallet signature and NFT ownership check", async () => {
    const wallet = makeSolanaKeypair();
    const challenge = createChallenge({
      wallet: wallet.address,
      nftId: NFT_ID,
      nowMs: 1_700_000_000_000,
    });
    const result = await unlockAugment({
      wallet: wallet.address,
      nftId: NFT_ID,
      signature: wallet.signMessage(challenge.message),
      challenge,
      nowMs: 1_700_000_000_000,
      metadata: metadata(),
      bundleBytes: SAMPLE_BUNDLE,
      ownsNft: async ({ wallet: owner, nftId }) => owner === wallet.address && nftId === NFT_ID,
    });

    assert.equal(result.ok, true);
    assert.equal(result.unlocked, true);
    assert.equal(result.augmentId, "example-augment");
  });

  it("refuses unlock when the signature is missing or invalid", async () => {
    const wallet = makeSolanaKeypair();
    const other = makeSolanaKeypair();
    const challenge = createChallenge({
      wallet: wallet.address,
      nftId: NFT_ID,
      nowMs: 1_700_000_000_000,
    });
    const result = await unlockAugment({
      wallet: wallet.address,
      nftId: NFT_ID,
      signature: other.signMessage(challenge.message),
      challenge,
      nowMs: 1_700_000_000_000,
      metadata: metadata(),
      bundleBytes: SAMPLE_BUNDLE,
      ownsNft: async () => true,
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /signature/i);
  });

  it("refuses unlock when the signed wallet does not hold the NFT", async () => {
    const wallet = makeSolanaKeypair();
    const challenge = createChallenge({
      wallet: wallet.address,
      nftId: NFT_ID,
      nowMs: 1_700_000_000_000,
    });
    const result = await unlockAugment({
      wallet: wallet.address,
      nftId: NFT_ID,
      signature: wallet.signMessage(challenge.message),
      challenge,
      nowMs: 1_700_000_000_000,
      metadata: metadata(),
      bundleBytes: SAMPLE_BUNDLE,
      ownsNft: async () => false,
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /hold/i);
  });

  it("refuses a replayed or expired challenge", async () => {
    const wallet = makeSolanaKeypair();
    const challenge = createChallenge({
      wallet: wallet.address,
      nftId: NFT_ID,
      nowMs: 1_700_000_000_000,
    });
    const args = {
      wallet: wallet.address,
      nftId: NFT_ID,
      signature: wallet.signMessage(challenge.message),
      challenge,
      metadata: metadata(),
      bundleBytes: SAMPLE_BUNDLE,
      ownsNft: async () => true,
    };

    const first = await unlockAugment({ ...args, nowMs: 1_700_000_000_000 });
    assert.equal(first.ok, true);

    const replay = await unlockAugment({ ...args, nowMs: 1_700_000_000_000 });
    assert.equal(replay.ok, false);
    assert.match(replay.error, /replay|used/i);

    const expiredChallenge = createChallenge({
      wallet: wallet.address,
      nftId: NFT_ID,
      nowMs: 1_700_000_000_000,
    });
    const expired = await unlockAugment({
      ...args,
      challenge: expiredChallenge,
      signature: wallet.signMessage(expiredChallenge.message),
      nowMs: 1_700_000_000_000 + 10 * 60 * 1000,
    });
    assert.equal(expired.ok, false);
    assert.match(expired.error, /expired/i);
  });

  it("refuses unlock when the bundle fingerprint does not match", async () => {
    const wallet = makeSolanaKeypair();
    const challenge = createChallenge({
      wallet: wallet.address,
      nftId: NFT_ID,
      nowMs: 1_700_000_000_000,
    });
    const result = await unlockAugment({
      wallet: wallet.address,
      nftId: NFT_ID,
      signature: wallet.signMessage(challenge.message),
      challenge,
      nowMs: 1_700_000_000_000,
      metadata: metadata(),
      bundleBytes: Buffer.from("tampered", "utf8"),
      ownsNft: async () => true,
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /mismatch/i);
  });
});
