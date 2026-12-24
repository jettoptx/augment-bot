import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const JTX_MINT_TODO = "TODO_JOSH_SET_JTX_MINT";

export function loadLoopConfig({ env = process.env } = {}) {
  const file = JSON.parse(readFileSync(join(ROOT, "config/loop.json"), "utf8"));
  return {
    ...file,
    jtxMint: env.JTX_MINT || file.jtxMint,
    usdcMint: env.USDC_MINT || file.usdcMint,
    jupiterQuoteUrl: env.JUPITER_QUOTE_URL || file.jupiterQuoteUrl,
    jupiterApiKey: env.JUPITER_API_KEY || "",
    liveFlag: env.JETT_LOOP_LIVE || "",
  };
}

export function isJtxMintConfigured(mint) {
  return Boolean(mint) && mint !== JTX_MINT_TODO && !String(mint).startsWith("TODO_");
}
