import { randomBytes } from "node:crypto";
import { loadAugmentBundle } from "./loader.js";
import { verifySolanaSignature } from "./solana-sign.js";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const usedNonces = new Set();

export function createChallenge({ wallet, nftId, nowMs = Date.now() }) {
  if (!wallet || !nftId) {
    throw new Error("wallet and nftId are required");
  }
  const nonce = randomBytes(16).toString("hex");
  const expiresAtMs = nowMs + CHALLENGE_TTL_MS;
  const message = [
    "jett-augment-unlock-v1",
    `wallet:${wallet}`,
    `nft:${nftId}`,
    `nonce:${nonce}`,
    `expires:${expiresAtMs}`,
  ].join("\n");

  return { wallet, nftId, nonce, issuedAtMs: nowMs, expiresAtMs, message };
}

export async function unlockAugment({
  wallet,
  nftId,
  signature,
  challenge,
  nowMs = Date.now(),
  metadata,
  bundleBytes,
  ownsNft,
}) {
  if (!challenge || challenge.wallet !== wallet || challenge.nftId !== nftId) {
    return { ok: false, error: "challenge does not match wallet and NFT" };
  }
  if (nowMs > challenge.expiresAtMs) {
    return { ok: false, error: "challenge expired" };
  }
  if (usedNonces.has(challenge.nonce)) {
    return { ok: false, error: "challenge already used (replay)" };
  }
  if (!signature || !verifySolanaSignature({ wallet, message: challenge.message, signature })) {
    return { ok: false, error: "wallet signature is missing or invalid" };
  }
  if (typeof ownsNft !== "function") {
    return { ok: false, error: "ownership checker is required" };
  }

  const holds = await ownsNft({ wallet, nftId });
  if (!holds) {
    return { ok: false, error: "wallet does not hold the augment NFT" };
  }

  const loaded = loadAugmentBundle({ metadata, bundleBytes });
  if (!loaded.ok) {
    return loaded;
  }

  usedNonces.add(challenge.nonce);
  return {
    ok: true,
    unlocked: true,
    wallet,
    nftId,
    augmentId: loaded.augmentId,
    bundleSha256: loaded.bundleSha256,
    bundleBytes: loaded.bundleBytes,
  };
}

export function resetUnlockNoncesForTests() {
  usedNonces.clear();
}
