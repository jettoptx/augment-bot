#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { loadAugmentBundle } from "../src/loader.js";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return "";
  return process.argv[index + 1] ?? "";
}

const metadataPath = arg("metadata");
const bundlePath = arg("bundle");
if (!metadataPath || !bundlePath) {
  console.error("Usage: node scripts/verify-bundle.js --metadata <json> --bundle <file>");
  process.exit(1);
}

const result = loadAugmentBundle({
  metadata: JSON.parse(readFileSync(metadataPath, "utf8")),
  bundleBytes: readFileSync(bundlePath),
});

if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}

console.log(`OK ${result.augmentId} ${result.bundleSha256}`);
