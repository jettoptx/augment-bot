import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadLoopConfig } from "../src/config.js";
import { runSwap } from "../src/swap.js";

const TEST_JTX = "JtxMint11111111111111111111111111111111111";

function quoteFetch(calls) {
  return async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      json: async () => ({
        inputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        outputMint: TEST_JTX,
        inAmount: "1000000",
        outAmount: "2500000",
        router: "metis",
        feeBps: 10,
        transaction: null,
      }),
    };
  };
}

describe("USDC to JTX swap dry-run", () => {
  it("quotes by default, prints the quote, and does not execute", async () => {
    const calls = [];
    const logs = [];
    const result = await runSwap({
      amount: "1000000",
      confirm: false,
      env: { JTX_MINT: TEST_JTX },
      fetchImpl: quoteFetch(calls),
      log: (line) => logs.push(line),
    });

    assert.equal(result.mode, "dry-run");
    assert.equal(result.executed, false);
    assert.equal(result.quote.outAmount, "2500000");
    assert.equal(calls.length, 1);
    assert.match(calls[0], /\/swap\/v2\/order/);
    assert.match(calls[0], /inputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/);
    assert.doesNotMatch(calls[0], /taker=/);
    assert.ok(logs.some((line) => /dry-run/i.test(line)));
    assert.ok(logs.some((line) => /2500000/.test(line)));
  });

  it("refuses to quote while the JTX mint is still the Josh TODO", async () => {
    const config = loadLoopConfig({ env: {} });
    assert.equal(config.jtxMint, "TODO_JOSH_SET_JTX_MINT");

    await assert.rejects(
      () =>
        runSwap({
          amount: "1000000",
          confirm: false,
          env: {},
          fetchImpl: async () => {
            throw new Error("should not quote");
          },
          log: () => {},
        }),
      /TODO_JOSH_SET_JTX_MINT|JTX mint/i,
    );
  });

  it("requires --confirm and LIVE before any execution path", async () => {
    const calls = [];
    const dry = await runSwap({
      amount: "1000000",
      confirm: true,
      env: { JTX_MINT: TEST_JTX },
      fetchImpl: quoteFetch(calls),
      log: () => {},
    });
    assert.equal(dry.executed, false);
    assert.match(dry.error, /LIVE/);

    await assert.rejects(
      () =>
        runSwap({
          amount: "1000000",
          confirm: true,
          env: { JTX_MINT: TEST_JTX, JETT_LOOP_LIVE: "LIVE" },
          fetchImpl: quoteFetch(calls),
          log: () => {},
        }),
      /JETT_SWAP_SIGNER|signer/i,
    );
  });

  it("never reads a signer from disk or from the repo", async () => {
    const result = await runSwap({
      amount: "1000000",
      confirm: false,
      env: { JTX_MINT: TEST_JTX, JETT_SWAP_SIGNER: "env-only-placeholder" },
      fetchImpl: quoteFetch([]),
      log: () => {},
    });
    assert.equal(result.executed, false);
    assert.equal(result.signerSource, "none");
  });
});
