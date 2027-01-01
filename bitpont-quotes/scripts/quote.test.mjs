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
    const {amount, from, to, slippageBps} = JSON.parse(opts.body);
    assert.equal(slippageBps, 50);
    assert.equal(amount, "9007199254740993");
    const data = {
      amount, submitted: false, provider: "debridge", expiresAt: Date.now() + 20000,
      source: {chainId: "evm:1", address: from, decimals: 6},
      destination: {chainId: "evm:8453", address: to, decimals: 6},
      warning: null, additionalSourceFee: null, executable: false,
      fee: {bps: 40, basis: "source-input", sourceAsset: from, state: "quoted", expectedBaseUnits: "36028797018963",
        recipient: "0x780f073c511C72fd49ead763F75e89a68B3075D9", referralCode: 33127,
        chainId: "evm:1", settlementVerified: false},
      minOut: "8900000000000000", outAmount: "8950000000000000"
    };
    const envelope = {state: "available", resource: "agent.bridgeQuote", servedAt: Date.now(), data};
    change(data, envelope);
    return Response.json(envelope);
  });
  const read = () => quote("bridge", "9007199254.740993");
  const clean = await read();
  assert.equal(clean.review, "https://www.bitpont.com/bridge/ethereum/usdc/base/usdc/#bridgeTicket");
  assert.equal(clean.minimumUSDC, "8900000000.000000");
  assert.equal(clean.inputFeeUSDC, "36028797.018963");
  assert.equal(clean.additionalSourceFeeETH, undefined);
  change = d => d.additionalSourceFee = {amount: "1000000000000000", symbol: "ETH", decimals: 18};
  assert.equal((await read()).additionalSourceFeeETH, "0.001000000000000000");
  change = d => d.slippageBps = 50;
  assert.equal((await read()).requestedSlippageBps, 50);
  for (change of [d => d.slippageBps = 100, d => d.slippageBps = "50",
    d => d.outAmount = String(2n ** 256n),
    d => d.additionalSourceFee = {amount: String(2n ** 256n), symbol: "ETH", decimals: 18},
    d => d.destination.chainId = "evm:10", d => d.submitted = true,
    d => d.expiresAt = Date.now() - 1, d => d.minOut = "0", d => d.minOut = d.amount,
    d => d.fee.expectedBaseUnits = "36028797018962", d => d.fee.bps = 0,
    d => d.fee.recipient = d.source.address, d => d.fee.chainId = "evm:8453",
    d => d.fee.settlementVerified = true, d => d.fee.referralCode++,
    d => delete d.warning, d => d.warning = "Check amount", d => delete d.additionalSourceFee,
    d => d.additionalSourceFee = {symbol: "ETH", decimals: 6, amount: "1"},
    d => d.executable = true, d => d.isPartial = true, (d, e) => e.expiresAt = Date.now() - 1,
    (d, e) => { delete d.expiresAt; e.expiresAt = Date.now() + 20000; }]) {
    await assert.rejects(read());
  }
});

test("show a swap's output fee separately and reject stale or mismatched estimates", async t => {
  let change = () => {};
  let status = 200;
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
      fee: {bps: 40, feeBps: 40, side: "output", mint: outputMint, amount: "2253",
        amountSource: "provider", collectionAccountState: "ready",
        account: "3jxYbKdyyVvnucTBMnUEXGiK6BCJvFHuDUcJx9qUCptA",
        recipient: "Dy1rNjNSqYNtdCj2YqKFLp4uytBXEUW712PGatynn74H"}
    };
    const envelope = {state: "available", resource: "agent.solQuote", servedAt: Date.now(), data: d};
    change(d, envelope);
    return Response.json(envelope, {status});
  });
  const read = () => quote("swap", "0.01");
  const x = await read();
  assert.equal(x.review, "https://www.bitpont.com/swap/sol/usdc/#swap-workspace");
  assert.equal(x.expectedUSDC, "0.561096");
  assert.equal(x.minimumUSDC, "0.558291");
  assert.equal(x.outputFeeUSDC, "0.002253");
  assert.equal(x.expiresUTC, undefined);
  for (status of [202, 206]) await assert.rejects(read(), new RegExp("HTTP " + status));
  status = 200;
  const earlier = Date.now() + 5000;
  change = (d, e) => { e.expiresAt = earlier; d.expiresAt = earlier + 5000; };
  assert.equal((await read()).expiresUTC, new Date(earlier).toISOString());
  change = d => d.minOut = "558290";
  assert.equal((await read()).minimumUSDC, "0.558290");
  for (change of [d => d.outputMint = d.inputMint, d => d.slippageBps = 35, d => d.feeReady = false,
    d => d.minOut = "558289", d => d.fee.bps = 0, d => d.fee.feeBps = 25,
    d => d.fee.amount = "2000", d => d.fee.account = d.outputMint,
    d => d.fee.recipient = d.inputMint, d => d.fee.collectionAccountState = "missing",
    (d, e) => e.servedAt -= 40000, (d, e) => e.state = "partial",
    (d, e) => e.partial = true, (d, e) => e.freshness = "stale", d => d.degraded = true,
    d => d.success = false, (d, e) => e.ok = false,
    (d, e) => e.error = {code: "unavailable"}, d => d.expiresAt = Date.now() - 1]) {
    await assert.rejects(read());
  }
});

test("return no estimate when the quote provider is unavailable", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response("", {status: 502}));
  await assert.rejects(quote("swap", "0.01"), /HTTP 502/);
  assert.equal(request.mock.callCount(), 1);
});
