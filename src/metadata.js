import { isSha256Hex, sha256Hex } from "./hash.js";

export const AUGMENT_STANDARD = "jett-augment-v1";

const SECRET_TRAIT = /(secret|private|password|mnemonic|seed|api[_-]?key|token|signer)/i;
const SECRET_VALUE = /(BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY|-----BEGIN)/;

function trait(metadata, name) {
  return metadata?.attributes?.find((item) => item.trait_type === name)?.value;
}

export function buildAugmentMetadata({
  name,
  description,
  imageUri,
  bundleUri,
  bundleBytes,
  augmentId,
}) {
  if (!name || !bundleUri || !bundleBytes || !augmentId) {
    throw new Error("name, bundleUri, bundleBytes, and augmentId are required");
  }

  const digest = sha256Hex(bundleBytes);
  return {
    name,
    description: description ?? "",
    image: imageUri ?? "",
    properties: {
      category: "augment",
      files: imageUri ? [{ uri: imageUri, type: "image/png" }] : [],
    },
    attributes: [
      { trait_type: "standard", value: AUGMENT_STANDARD },
      { trait_type: "augment_id", value: augmentId },
      { trait_type: "bundle_uri", value: bundleUri },
      { trait_type: "bundle_sha256", value: digest },
      { trait_type: "nft_standard", value: "metaplex-core" },
    ],
  };
}

export function validateAugmentMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") {
    return { ok: false, error: "metadata must be an object" };
  }
  if (!metadata.name) {
    return { ok: false, error: "metadata.name is required" };
  }

  const digest = trait(metadata, "bundle_sha256");
  if (!isSha256Hex(digest)) {
    return { ok: false, error: "bundle_sha256 must be a 64-character lowercase hex SHA-256" };
  }

  const bundleUri = trait(metadata, "bundle_uri");
  if (!bundleUri || typeof bundleUri !== "string") {
    return { ok: false, error: "bundle_uri is required and must point at the off-chain bundle" };
  }

  if (trait(metadata, "standard") !== AUGMENT_STANDARD) {
    return { ok: false, error: `standard must be ${AUGMENT_STANDARD}` };
  }

  const secrets = assertNoSecretsInMetadata(metadata);
  if (!secrets.ok) return secrets;

  return { ok: true, bundleSha256: digest, bundleUri, augmentId: trait(metadata, "augment_id") };
}

export function assertNoSecretsInMetadata(metadata) {
  const stack = [metadata];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current == null) continue;
    if (typeof current === "string") {
      if (SECRET_VALUE.test(current)) {
        return { ok: false, error: "metadata must not contain secrets" };
      }
      continue;
    }
    if (Array.isArray(current)) {
      stack.push(...current);
      continue;
    }
    if (typeof current === "object") {
      for (const [key, value] of Object.entries(current)) {
        if (SECRET_TRAIT.test(key) || (key === "trait_type" && SECRET_TRAIT.test(String(value)))) {
          return { ok: false, error: "metadata must not contain secrets" };
        }
        stack.push(value);
      }
    }
  }
  return { ok: true };
}
