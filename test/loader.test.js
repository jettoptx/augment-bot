import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAugmentMetadata } from "../src/metadata.js";
import { loadAugmentBundle } from "../src/loader.js";
import { SAMPLE_BUNDLE } from "./helpers.js";

function metadataFor(bytes) {
  return buildAugmentMetadata({
    name: "Example Augment",
    description: "Signed copy of a builder agent.",
    imageUri: "ipfs://example-image",
    bundleUri: "ipfs://example-bundle",
    bundleBytes: bytes,
    augmentId: "example-augment",
  });
}

describe("augment loader fingerprint check", () => {
  it("loads the bundle when the recomputed SHA-256 matches metadata", () => {
    const loaded = loadAugmentBundle({
      metadata: metadataFor(SAMPLE_BUNDLE),
      bundleBytes: SAMPLE_BUNDLE,
    });
    assert.equal(loaded.ok, true);
    assert.equal(loaded.augmentId, "example-augment");
    assert.deepEqual(loaded.bundleBytes, SAMPLE_BUNDLE);
  });

  it("refuses to run when the bundle hash does not match metadata", () => {
    const loaded = loadAugmentBundle({
      metadata: metadataFor(SAMPLE_BUNDLE),
      bundleBytes: Buffer.from("tampered-bundle", "utf8"),
    });
    assert.equal(loaded.ok, false);
    assert.match(loaded.error, /mismatch/i);
    assert.equal(loaded.bundleBytes, undefined);
  });
});
