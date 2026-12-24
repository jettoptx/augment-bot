#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { buildAugmentMetadata } from "../src/metadata.js";

function arg(name, fallback = "") {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

const bundlePath = arg("bundle");
if (!bundlePath) {
  console.error("Usage: node scripts/build-metadata.js --bundle <file> --name <name> --bundle-uri <ipfs-or-arweave> --augment-id <id> [--image-uri <uri>] [--out <file>]");
  process.exit(1);
}

const metadata = buildAugmentMetadata({
  name: arg("name", "Jett Augment"),
  description: arg("description", "Signed copy of a builder agent. Bundle stays off-chain."),
  imageUri: arg("image-uri"),
  bundleUri: arg("bundle-uri"),
  bundleBytes: readFileSync(bundlePath),
  augmentId: arg("augment-id", "augment"),
});

const out = arg("out");
const json = `${JSON.stringify(metadata, null, 2)}\n`;
if (out) writeFileSync(out, json);
else process.stdout.write(json);
