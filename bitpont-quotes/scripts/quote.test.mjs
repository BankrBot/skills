import {test} from "node:test";
import assert from "node:assert/strict";
import {quote} from "./quote.mjs";

test("reject invalid inputs before any network call", async t => {
  const request = t.mock.method(globalThis, "fetch", () => assert.fail());
  for (const amount of ["-1", "0", "1.0000001", "1e2", "0xA", "."]) {
    await assert.rejects(quote("bridge", amount));
  }
  await assert.rejects(quote("swap", "1", 301));
  await assert.rejects(quote("unknown", "1"));
  assert.equal(request.mock.callCount(), 0);
});

test("preserve exact units and reject unusable bridge results", async t => {
  let change = () => {};
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://www.bitpont.com/api/v1/agent/bridge/quote");
    const {amount, from, to} = JSON.parse(opts.body);
    assert.equal(amount, "9007199254740993");
    const data = {
      amount, submitted: false, provider: "debridge", expiresAt: Date.now() + 20000,
      source: {chainId: "evm:1", address: from, decimals: 6},
      destination: {chainId: "evm:8453", address: to, decimals: 6},
      fee: {bps: 40, basis: "source-input", sourceAsset: from, state: "quoted", expectedBaseUnits: "36028797018963"},
      minOut: "8900000000000000", outAmount: "8950000000000000"
    };
    change(data);
    return Response.json({state: "available", resource: "agent.bridgeQuote", servedAt: Date.now(), data});
  });
  const read = () => quote("bridge", "9007199254.740993");
  assert.equal((await read()).minimumUSDC, "8900000000.000000");
  for (change of [d => d.destination.chainId = "evm:10", d => d.submitted = true,
    d => d.expiresAt = Date.now() - 1, d => d.minOut = "0", d => d.minOut = d.amount]) {
    await assert.rejects(read());
  }
});

test("show a swap's output fee separately and reject stale or mismatched estimates", async t => {
  let change = () => {};
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://www.bitpont.com/api/v1/agent/swap/solana/quote");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    const {amount, inputMint, outputMint, slippageBps} = JSON.parse(opts.body);
    assert.equal(amount, "10000000");
    assert.equal(slippageBps, 50);
    const d = {
      amount, inputMint, outputMint, slippageBps, submitted: false, feeReady: true,
      outAmount: "561096", minOut: "558291",
      fee: {bps: 40, side: "output", mint: outputMint, amount: "2253"}
    };
    const envelope = {state: "available", resource: "agent.solQuote", servedAt: Date.now(), data: d};
    change(d, envelope);
    return Response.json(envelope);
  });
  const read = () => quote("swap", "0.01");
  const x = await read();
  assert.equal(x.expectedUSDC, "0.561096");
  assert.equal(x.minimumUSDC, "0.558291");
  assert.equal(x.outputFeeUSDC, "0.002253");
  assert.equal(x.expiresUTC, undefined);
  for (change of [d => d.outputMint = d.inputMint, d => d.slippageBps = 35, d => d.feeReady = false,
    (d, e) => e.servedAt -= 40000, (d, e) => e.state = "partial"]) {
    await assert.rejects(read());
  }
});

test("return no estimate when the quote provider is unavailable", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response("", {status: 502}));
  await assert.rejects(quote("swap", "0.01"), /HTTP 502/);
  assert.equal(request.mock.callCount(), 1);
});
