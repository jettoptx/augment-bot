import { createPublicKey, verify } from "node:crypto";
import { decodeBase58 } from "./base58.js";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function verifySolanaSignature({ wallet, message, signature }) {
  try {
    const publicKeyBytes = decodeBase58(wallet);
    const signatureBytes = decodeBase58(signature);
    if (publicKeyBytes.length !== 32 || signatureBytes.length !== 64) {
      return false;
    }
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, publicKeyBytes]),
      format: "der",
      type: "spki",
    });
    const bytes = typeof message === "string" ? Buffer.from(message, "utf8") : message;
    return verify(null, bytes, key, signatureBytes);
  } catch {
    return false;
  }
}
