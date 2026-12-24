import { generateKeyPairSync, sign } from "node:crypto";
import { encodeBase58 } from "../src/base58.js";

export function makeSolanaKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ type: "spki", format: "der" });
  const rawPublic = spki.subarray(spki.length - 32);
  return {
    publicKey,
    privateKey,
    address: encodeBase58(rawPublic),
    signMessage(message) {
      const bytes = typeof message === "string" ? Buffer.from(message, "utf8") : message;
      return encodeBase58(sign(null, bytes, privateKey));
    },
  };
}

export const SAMPLE_BUNDLE = Buffer.from(
  "signed-augment-bundle-v1\nbuilder: example\n",
  "utf8",
);
