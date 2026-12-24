import { sha256Hex } from "./hash.js";
import { validateAugmentMetadata } from "./metadata.js";

export function loadAugmentBundle({ metadata, bundleBytes }) {
  const valid = validateAugmentMetadata(metadata);
  if (!valid.ok) {
    return { ok: false, error: valid.error };
  }
  if (!bundleBytes) {
    return { ok: false, error: "bundle bytes are required" };
  }

  const actual = sha256Hex(bundleBytes);
  if (actual !== valid.bundleSha256) {
    return {
      ok: false,
      error: `bundle SHA-256 mismatch: metadata ${valid.bundleSha256} != recomputed ${actual}`,
    };
  }

  return {
    ok: true,
    augmentId: valid.augmentId,
    bundleUri: valid.bundleUri,
    bundleSha256: actual,
    bundleBytes,
  };
}
