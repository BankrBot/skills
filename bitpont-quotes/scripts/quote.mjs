const origin = "https://www.bitpont.com";
const sol = "So11111111111111111111111111111111111111112";
const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const ethereum = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const base = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function check(ok, message = "Unrecognized quote. No estimate available.") {
  if (!ok) throw new Error(message);
}

function display(units, decimals) {
  check(typeof units === "string" && /^[0-9]{1,78}$/.test(units));
  check(BigInt(units) < 2n ** 256n);
  const digits = units.padStart(decimals + 1, "0");
  return digits.slice(0, -decimals) + "." + digits.slice(-decimals);
}

function checkAvailability(value) {
  const unusable = ["partial", "degraded", "stale", "expired", "pending", "unavailable", "error"];
  check(value && value.error == null && value.available !== false &&
    value.ok !== false && value.success !== false &&
    (value.state === undefined || value.state === "available") &&
    !unusable.includes(value.freshness) && !unusable.includes(value.status) &&
    !value.partial && !value.isPartial && !value.stale && !value.degraded && !value.expired &&
    !value.executable && !value.submitted);
}

export async function quote(route, input, slippageBps = 50) {
  check(route === "swap" || route === "bridge", "Choose swap or bridge.");
  const swap = route === "swap";
  const decimals = swap ? 9 : 6;
  check(typeof input === "string" && /^(0|[1-9]\d{0,19})(\.\d+)?$/.test(input),
    "Supply a positive decimal amount.");
  const [whole, fraction = ""] = input.split(".");
  check(fraction.length <= decimals, "Too many decimal places.");
  const units = BigInt(whole + fraction.padEnd(decimals, "0"));
  check(units > 0n && (!swap || units < 2n ** 64n), "Invalid input amount.");
  check(Number.isInteger(slippageBps) && slippageBps >= 1 && slippageBps <= 300,
    "Slippage must be an integer from 1 to 300 bps.");

  const amount = String(units);
  const path = swap ? "swap/solana/quote" : "bridge/quote";
  const pair = swap ? {inputMint: sol, outputMint: usdc}
    : {sourceChain: "evm:1", from: ethereum, destinationChain: "evm:8453", to: base};
  const response = await fetch(origin + "/api/v1/agent/" + path, {
    method: "POST", redirect: "error", credentials: "omit",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({...pair, amount, slippageBps}),
    signal: AbortSignal.timeout(20000)
  });
  check(response.status === 200, "Quote unavailable (HTTP " + response.status + ").");
  const envelope = await response.json();
  checkAvailability(envelope);
  const {resource, state, servedAt, data: d} = envelope;
  checkAvailability(d);
  check(state === "available" && d?.submitted === false && d.amount === amount);
  check(Number.isSafeInteger(servedAt) && Math.abs(Date.now() - servedAt) < 30000,
    "Quote response is stale or the clock is incorrect.");
  const expectedUSDC = display(d.outAmount, 6);
  const minimumUSDC = display(d.minOut, 6);
  check(BigInt(d.minOut) > 0n && BigInt(d.minOut) <= BigInt(d.outAmount));
  const fee = d.fee;
  // Verify the published terms for these two routes. Never deduct the fee again.
  check(fee?.bps === 40);
  const result = {
    input: input + (swap ? " SOL on Solana" : " USDC on Ethereum"),
    destination: swap ? "Solana" : "Base", expectedUSDC, minimumUSDC,
    requestedSlippageBps: slippageBps, quotedFeeBps: fee.bps,
    servedUTC: new Date(servedAt).toISOString()
  };
  if (swap) {
    check(resource === "agent.solQuote" && d.inputMint === sol && d.outputMint === usdc);
    check(d.slippageBps === slippageBps && d.feeReady === true);
    const output = BigInt(d.outAmount);
    check(output < 2n ** 64n && BigInt(d.minOut) >= output * BigInt(10000 - slippageBps) / 10000n);
    check(fee.side === "output" && fee.mint === usdc && fee.feeBps === fee.bps &&
      fee.collectionAccountState === "ready" && ["provider", "output-estimate"].includes(fee.amountSource) &&
      fee.account === "3jxYbKdyyVvnucTBMnUEXGiK6BCJvFHuDUcJx9qUCptA" &&
      fee.recipient === "Dy1rNjNSqYNtdCj2YqKFLp4uytBXEUW712PGatynn74H");
    result.outputFeeUSDC = display(fee.amount, 6);
    // Jupiter quotes net output. Allow one base unit of rounding when reconstructing its fee.
    const difference = BigInt(fee.amount) - output * 40n / 9960n;
    check(BigInt(fee.amount) > 0n && difference >= -1n && difference <= 1n);
    result.review = origin + "/swap/sol/usdc/#swap-workspace";
  } else {
    check(resource === "agent.bridgeQuote" && d.provider === "debridge" &&
      d.executable === false && (d.warning === null || d.warning === ""));
    // A provider can omit the echo, but a conflicting tolerance invalidates the preview.
    check(d.slippageBps === undefined || d.slippageBps === slippageBps);
    check(d.source.chainId === "evm:1" && d.source.address === ethereum && d.source.decimals === 6);
    check(d.destination.chainId === "evm:8453" && d.destination.address === base && d.destination.decimals === 6);
    check(fee.basis === "source-input" && fee.sourceAsset === ethereum && fee.state === "quoted");
    check(fee.chainId === d.source.chainId && fee.settlementVerified === false &&
      fee.referralCode === 33127 && fee.recipient?.toLowerCase() === "0x780f073c511c72fd49ead763f75e89a68b3075d9" &&
      fee.expectedBaseUnits === String(units * 40n / 10000n) && fee.expectedBaseUnits !== "0");
    result.inputFeeUSDC = display(fee.expectedBaseUnits, 6);
    const extra = d.additionalSourceFee;
    if (extra !== null) {
      check(extra?.symbol === "ETH" && extra.decimals === 18);
      result.additionalSourceFeeETH = display(extra.amount, 18);
    }
    result.provider = "deBridge";
    result.review = origin + "/bridge/ethereum/usdc/base/usdc/#bridgeTicket";
  }
  // An envelope may shorten a quote but cannot replace the bridge provider's deadline.
  if (!swap) check(d.expiresAt != null, "Missing bridge quote deadline.");
  const deadlines = [d.expiresAt, envelope.expiresAt].filter(value => value != null);
  if (deadlines.length) {
    check(deadlines.every(value => Number.isSafeInteger(value) && value > Date.now()), "Expired or invalid quote deadline.");
    result.expiresUTC = new Date(Math.min(...deadlines)).toISOString();
  }
  return result;
}
