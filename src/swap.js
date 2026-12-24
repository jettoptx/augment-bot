import { isJtxMintConfigured, loadLoopConfig } from "./config.js";

function readSignerFromEnv(env) {
  const value = env.JETT_SWAP_SIGNER;
  if (!value) return null;
  return { source: "env", present: true };
}

export async function runSwap({
  amount,
  confirm = false,
  env = process.env,
  fetchImpl = fetch,
  log = console.log,
} = {}) {
  if (!amount || !/^[0-9]+$/.test(String(amount))) {
    throw new Error("amount must be an integer USDC atomic amount");
  }

  const config = loadLoopConfig({ env });
  if (!isJtxMintConfigured(config.jtxMint)) {
    throw new Error(
      "JTX mint is unset. TODO(Josh): set JTX_MINT or config/loop.json jtxMint. Do not guess it.",
    );
  }

  const url = new URL(config.jupiterQuoteUrl);
  url.searchParams.set("inputMint", config.usdcMint);
  url.searchParams.set("outputMint", config.jtxMint);
  url.searchParams.set("amount", String(amount));

  const headers = {};
  if (config.jupiterApiKey) headers["x-api-key"] = config.jupiterApiKey;

  const response = await fetchImpl(url, { headers });
  if (!response.ok) {
    throw new Error(`Jupiter quote failed with HTTP ${response.status}`);
  }
  const quote = await response.json();

  log("DRY-RUN quote USDC -> JTX");
  log(`inAmount: ${quote.inAmount}`);
  log(`outAmount: ${quote.outAmount}`);
  log(`router: ${quote.router ?? "unknown"}`);
  log("No swap is sent unless Josh says LIVE and --confirm is passed.");

  if (!confirm) {
    return {
      mode: "dry-run",
      executed: false,
      quote,
      signerSource: "none",
    };
  }

  if (config.liveFlag !== "LIVE") {
    return {
      mode: "dry-run",
      executed: false,
      quote,
      signerSource: "none",
      error: "Refusing to execute: nothing is live until Josh says LIVE.",
    };
  }

  const signer = readSignerFromEnv(env);
  if (!signer) {
    throw new Error("JETT_SWAP_SIGNER must be set in the environment. Keys never come from the repo.");
  }

  return {
    mode: "live-gated",
    executed: false,
    quote,
    signerSource: "env",
    error:
      "LIVE and --confirm were set, but this public template still does not broadcast a swap. Josh must approve a later live change.",
  };
}
