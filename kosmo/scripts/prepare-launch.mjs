#!/usr/bin/env node
// Kosmo Protocol: prepare an UNSIGNED Instant Launch transaction for a Bankr wallet.
// This script never signs, never sends, and never reads a private key.
// It mines the vanity salt, computes the start tick, simulates the launch, and prints
// the body to POST to https://api.bankr.bot/wallet/submit.
//
// Usage (every setting flag is required; the script fills nothing in by itself):
//   node prepare-launch.mjs --creator 0x... --chain 8453 --name "Example" --symbol EXMPL \
//     --supply 1000000000 --holder-bps 0 --burn-bps 0 --buy-fee-bps 100 --sell-fee-bps 100 \
//     --suffix fee [--quote 0x...] [--first-buy 0.01] [--rpc https://...]

import { createPublicClient, defineChain, encodeFunctionData, getAddress, http, isAddress, parseAbi, parseUnits, zeroAddress } from "viem";
import { base, bsc, ink, mainnet } from "viem/chains";

const robinhood = defineChain({
  id: 4663, name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
});

const ETH_RESERVE = 1391772000000000000n;
const BNB_RESERVE = 4390000000000000000n;
const CHAINS = {
  1:     { name: "Ethereum",        factory: "0x3fdf7f1d5d55e23b82561dd9c516f8d004cd9cdf", executor: "0x1a7b62062974c77f1f7e42e44fafe560dd717d65", reserve: ETH_RESERVE, chain: mainnet,   bankrSubmit: true },
  56:    { name: "BNB Chain",       factory: "0x53a8e730961fdd1c94878eb1e90235b1eb2e4377", executor: "0xa66ab745e14a8ee1ae972c5e527ba9a0d78d0564", reserve: BNB_RESERVE, chain: bsc,       bankrSubmit: true },
  8453:  { name: "Base",            factory: "0x0c451c9c26608cc66c88ca699bf669bc489b895a", executor: "0xd50ff696e05cf03a7c65b3260a52e76477260ae3", reserve: ETH_RESERVE, chain: base,      bankrSubmit: true },
  4663:  { name: "Robinhood Chain", factory: "0xaad2c3c3012c4a71d09f47f9c7463b4b1eddb793", executor: "0x4739d39f51f9b1d9ff4cEb677da4082b51e66311", reserve: ETH_RESERVE, chain: robinhood, bankrSubmit: true },
  57073: { name: "Ink",             factory: "0x8b75a562eec5e85f8ec742ade9dd448ba9568011", executor: "0xe7c2299c936ad0ace926b60cb244416cca38aec8", reserve: ETH_RESERVE, chain: ink,       bankrSubmit: false },
};

const FACTORY_ABI = parseAbi([
  "function createLaunchDirectV3Vanity(string name, string symbol, uint256 tokenSupply, uint256 holderShareBps, uint256 burnShareBps, uint256 creatorBuyFeeBps, uint256 creatorSellFeeBps, int24 startTick, address quoteAsset, uint256 minTokensOut, bytes32 salt, uint8 suffixLength, uint32 suffixValue) payable returns (address token, address buybackAdapter)",
]);
const EXECUTOR_ABI = parseAbi(["function quoteAssetConfigs(address) view returns (bool approved, uint256 graduationThreshold, uint256 virtualReserve)"]);
const API = (process.env.KOSMO_BASE_URL || "https://kosmoprotocol.com").replace(/\/+$/, "");

function fail(msg) { console.error(JSON.stringify({ ok: false, error: msg }, null, 2)); process.exit(1); }

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith("--")) fail("Unexpected argument: " + a);
  const key = a.slice(2);
  const val = process.argv[i + 1];
  if (val === undefined || val.startsWith("--")) fail("Missing value for --" + key);
  args[key] = val; i++;
}

const REQUIRED = ["creator", "chain", "name", "symbol", "supply", "holder-bps", "burn-bps", "buy-fee-bps", "sell-fee-bps", "suffix"];
const missing = REQUIRED.filter((k) => args[k] === undefined);
if (missing.length) fail("Missing required setting(s): " + missing.map((k) => "--" + k).join(", ") + ". These belong to the owner. Ask, or offer the suggestions in SKILL.md and get them confirmed.");

const chainId = Number(args.chain);
const c = CHAINS[chainId];
if (!c) fail("Unsupported --chain " + args.chain + ". Supported: 1, 56, 8453, 4663, 57073.");
if (!isAddress(args.creator)) fail("--creator must be a 0x address (the Bankr wallet's EVM address).");
const creator = getAddress(args.creator.toLowerCase());

const intIn = (k, max) => {
  if (!/^\d+$/.test(args[k])) fail("--" + k + " must be a whole number.");
  const v = Number(args[k]);
  if (v > max) fail("--" + k + " must be from 0 to " + max + ".");
  return BigInt(v);
};
const holder = intIn("holder-bps", 10000), burn = intIn("burn-bps", 10000);
const buyFee = intIn("buy-fee-bps", 1000), sellFee = intIn("sell-fee-bps", 1000);

if (!/^\d+$/.test(args.supply)) fail("--supply must be whole tokens, e.g. 1000000000.");
const supplyRaw = parseUnits(args.supply, 18);
if (supplyRaw < parseUnits("1000000", 18) || supplyRaw > parseUnits("1000000000000", 18)) fail("--supply must be between 1,000,000 and 1,000,000,000,000.");

const suffix = args.suffix.toLowerCase();
if (!/^[0-9a-f]{3,5}$/.test(suffix)) fail("--suffix must be 3 to 5 hex characters.");

let quote = zeroAddress;
if (args.quote && args.quote.toLowerCase() !== zeroAddress) {
  if (!isAddress(args.quote)) fail("--quote must be a 0x address.");
  quote = getAddress(args.quote.toLowerCase());
}
let value = 0n;
if (args["first-buy"] !== undefined) {
  if (!/^\d+(\.\d+)?$/.test(args["first-buy"])) fail("--first-buy must be a decimal amount of the native coin.");
  value = parseUnits(args["first-buy"], 18);
}
if (value > 0n && quote !== zeroAddress) fail("--first-buy only works with the native coin as quote.");

const rpc = args.rpc || process.env["KOSMO_RPC_" + chainId] || c.chain.rpcUrls.default.http[0];
if (!rpc) fail("No RPC for " + c.name + ". Pass --rpc.");
const client = createPublicClient({ chain: c.chain, transport: http(rpc) });

try {
  let reserveRaw = c.reserve;
  if (quote !== zeroAddress) {
    const [approved, , virtualReserve] = await client.readContract({ address: c.executor, abi: EXECUTOR_ABI, functionName: "quoteAssetConfigs", args: [quote] });
    if (!approved) fail("Quote asset " + quote + " is not approved on " + c.name + ".");
    reserveRaw = virtualReserve;
  }

  const mineRes = await fetch(API + "/api/vanity/mine", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ creator, name: args.name, symbol: args.symbol, tokenSupply: supplyRaw.toString(), suffix, factory: c.factory }),
  });
  const mined = await mineRes.json().catch(() => ({}));
  if (!mineRes.ok || !mined.salt || !mined.address) fail("Vanity mining failed (" + mineRes.status + "): " + JSON.stringify(mined));
  const token = getAddress(mined.address.toLowerCase());
  if (!token.toLowerCase().endsWith(suffix)) fail("Mined address " + token + " does not end with " + suffix + ".");

  // Start tick orientation rule from https://kosmoprotocol.com/docs/agents.md
  const quoteFirst = quote === zeroAddress || BigInt(quote) < BigInt(token);
  const ratio = quoteFirst ? Number(supplyRaw) / Number(reserveRaw) : Number(reserveRaw) / Number(supplyRaw);
  const startTick = Math.floor(Math.log(ratio) / Math.log(1.0001));

  // Same minimum as the Kosmo MCP server: a quarter of the naive first-buy estimate.
  const minTokensOut = value > 0n ? ((value * supplyRaw) / reserveRaw) / 4n : 0n;

  const callArgs = [args.name, args.symbol, supplyRaw, holder, burn, buyFee, sellFee, startTick, quote, minTokensOut, mined.salt, suffix.length, parseInt(suffix, 16)];
  const sim = await client.simulateContract({ address: c.factory, abi: FACTORY_ABI, functionName: "createLaunchDirectV3Vanity", args: callArgs, account: creator, value });
  if (sim.result[0].toLowerCase() !== token.toLowerCase()) fail("Simulation created " + sim.result[0] + ", not the mined " + token + ". Do not send.");

  const data = encodeFunctionData({ abi: FACTORY_ABI, functionName: "createLaunchDirectV3Vanity", args: callArgs });
  const out = {
    ok: true,
    chainId, chainName: c.name,
    creator,
    predictedToken: token,
    startTick,
    quoteAsset: quote,
    simulation: "passed",
    unsignedTransaction: { from: creator, to: getAddress(c.factory), data, value: value.toString() },
    bankrSubmit: c.bankrSubmit
      ? { method: "POST", url: "https://api.bankr.bot/wallet/submit",
          body: { transaction: { to: getAddress(c.factory), chainId, data, value: value.toString(), gas: "9000000" }, description: "Kosmo launch " + args.symbol, waitForConfirmation: true } }
      : null,
    bankrNote: c.bankrSubmit ? "Submit only after the owner confirms the summary." : "Bankr does not list Ink for /wallet/submit. Send unsignedTransaction from a wallet the operator controls.",
    summary: {
      name: args.name, symbol: args.symbol, tokenSupply: args.supply,
      holderShareBps: Number(holder), burnShareBps: Number(burn),
      creatorBuyFeeBps: Number(buyFee), creatorSellFeeBps: Number(sellFee),
      suffix, firstBuyWei: value.toString(),
    },
    nextSteps: [
      "Show summary, predictedToken and value to the owner and get a clear yes.",
      "POST bankrSubmit.body to /wallet/submit with the Bankr API key.",
      "Sign the Kosmo metadata message with /wallet/sign personal_sign, then upload the logo and save metadata.",
    ],
  };
  console.log(JSON.stringify(out, null, 2));
} catch (e) {
  fail(e instanceof Error ? (e.shortMessage || e.message) : String(e));
}
