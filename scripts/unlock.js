#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { createChallenge, unlockAugment } from "../src/unlock.js";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return "";
  return process.argv[index + 1] ?? "";
}

const wallet = arg("wallet");
const nftId = arg("nft");
const signature = arg("signature");
const metadataPath = arg("metadata");
const bundlePath = arg("bundle");
const challengePath = arg("challenge");

if (!wallet || !nftId) {
  console.error("Usage:");
  console.error("  node scripts/unlock.js --wallet <pubkey> --nft <asset> --issue-challenge");
  console.error("  node scripts/unlock.js --wallet <pubkey> --nft <asset> --challenge <file> --signature <base58> --metadata <json> --bundle <file> --owns-nft yes");
  process.exit(1);
}

if (process.argv.includes("--issue-challenge")) {
  const challenge = createChallenge({ wallet, nftId });
  process.stdout.write(`${JSON.stringify(challenge, null, 2)}\n`);
  process.exit(0);
}

if (!signature || !challengePath || !metadataPath || !bundlePath) {
  console.error("unlock requires --challenge, --signature, --metadata, and --bundle");
  process.exit(1);
}

const owns = arg("owns-nft") === "yes";
const result = await unlockAugment({
  wallet,
  nftId,
  signature,
  challenge: JSON.parse(readFileSync(challengePath, "utf8")),
  metadata: JSON.parse(readFileSync(metadataPath, "utf8")),
  bundleBytes: readFileSync(bundlePath),
  ownsNft: async () => owns,
});

if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}

console.log(`unlocked ${result.augmentId} for ${result.wallet}`);
