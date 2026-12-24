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
  const digits = units.padStart(decimals + 1, "0");
  return digits.slice(0, -decimals) + "." + digits.slice(-decimals);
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
  check(response.ok, "Quote unavailable (HTTP " + response.status + ").");
  const {resource, state, servedAt, data: d} = await response.json();
  check(state === "available" && d?.submitted === false && d.amount === amount);
  check(Number.isSafeInteger(servedAt) && Math.abs(Date.now() - servedAt) < 30000,
    "Quote response is stale or the clock is incorrect.");
  const expectedUSDC = display(d.outAmount, 6);
  const minimumUSDC = display(d.minOut, 6);
  check(BigInt(d.minOut) > 0n && BigInt(d.minOut) <= BigInt(d.outAmount));
  const fee = d.fee;
  check(Number.isInteger(fee?.bps) && fee.bps >= 0 && fee.bps <= 10000);
  const result = {
    input: input + (swap ? " SOL on Solana" : " USDC on Ethereum"),
    destination: swap ? "Solana" : "Base", expectedUSDC, minimumUSDC,
    requestedSlippageBps: slippageBps, quotedFeeBps: fee.bps,
    servedUTC: new Date(servedAt).toISOString()
  };
  if (swap) {
    check(resource === "agent.solQuote" && d.inputMint === sol && d.outputMint === usdc);
    check(d.slippageBps === slippageBps && d.feeReady === true);
    check(fee.side === "output" && fee.mint === usdc);
    result.outputFeeUSDC = display(fee.amount, 6);
    result.review = origin + "/swap/sol/usdc/";
  } else {
    check(resource === "agent.bridgeQuote" && d.provider === "debridge" && !d.warning);
    check(d.source.chainId === "evm:1" && d.source.address === ethereum && d.source.decimals === 6);
    check(d.destination.chainId === "evm:8453" && d.destination.address === base && d.destination.decimals === 6);
    check(fee.basis === "source-input" && fee.sourceAsset === ethereum && fee.state === "quoted");
    result.inputFeeUSDC = display(fee.expectedBaseUnits, 6);
    const extra = d.additionalSourceFee;
    if (extra != null) {
      check(extra.symbol === "ETH" && extra.decimals === 18);
      result.additionalSourceFeeETH = display(extra.amount, 18);
    }
    result.provider = "deBridge";
    result.review = origin + "/bridge/ethereum/usdc/base/usdc/";
  }
  if (!swap || d.expiresAt != null) {
    check(Number.isSafeInteger(d.expiresAt) && d.expiresAt > Date.now(), "Missing or expired quote deadline.");
    result.expiresUTC = new Date(d.expiresAt).toISOString();
  }
  return result;
}
