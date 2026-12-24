import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sha256Hex } from "../src/hash.js";
import {
  buildAugmentMetadata,
  validateAugmentMetadata,
  assertNoSecretsInMetadata,
} from "../src/metadata.js";
import { SAMPLE_BUNDLE } from "./helpers.js";

describe("augment NFT metadata spec", () => {
  it("puts the bundle SHA-256 in metadata and keeps the bundle URI off-chain", () => {
    const digest = sha256Hex(SAMPLE_BUNDLE);
    const metadata = buildAugmentMetadata({
      name: "Example Augment",
      description: "Signed copy of a builder agent. Bundle stays off-chain.",
      imageUri: "ipfs://example-image",
      bundleUri: "ipfs://example-bundle",
      bundleBytes: SAMPLE_BUNDLE,
      augmentId: "example-augment",
    });

    assert.equal(metadata.properties.category, "augment");
    assert.equal(metadata.attributes.find((a) => a.trait_type === "bundle_sha256").value, digest);
    assert.equal(metadata.attributes.find((a) => a.trait_type === "bundle_uri").value, "ipfs://example-bundle");
    assert.equal(metadata.attributes.find((a) => a.trait_type === "standard").value, "jett-augment-v1");
    assert.equal(validateAugmentMetadata(metadata).ok, true);
  });

  it("rejects metadata that omits the bundle fingerprint", () => {
    const result = validateAugmentMetadata({
      name: "Broken",
      description: "missing hash",
      attributes: [],
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /bundle_sha256/);
  });

  it("rejects secrets in metadata", () => {
    const metadata = buildAugmentMetadata({
      name: "Example Augment",
      description: "ok",
      imageUri: "ipfs://example-image",
      bundleUri: "ipfs://example-bundle",
      bundleBytes: SAMPLE_BUNDLE,
      augmentId: "example-augment",
    });
    metadata.attributes.push({ trait_type: "api_key", value: "should-not-be-here" });
    const result = assertNoSecretsInMetadata(metadata);
    assert.equal(result.ok, false);
  });
});
