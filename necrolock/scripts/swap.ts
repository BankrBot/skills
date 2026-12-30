// Buy or sell a Necrolock coin through Uniswap's Universal Router.
//   ACCOUNT=0x<Bankr wallet> [CHAIN=bnb] node … scripts/swap.ts buy  <token> <amount of pair currency> [--slippage=300]
//   ACCOUNT=0x<Bankr wallet> [CHAIN=bnb] node … scripts/swap.ts sell <token> <amount of coin, or 50%>  [--slippage=300]
// prints the transactions (Permit2 approvals first when needed) for Bankr to submit.
// The native pair pays and receives ETH (BNB with CHAIN=bnb). Other pairs (USDC, USDT, AAPLc…) use Permit2 for the input token.
// On Arc (CHAIN=arc) the only pair is USDC, an ERC-20 that also pays the gas: buys go through Permit2; keep some USDC for gas.
import { encodeAbiParameters, encodeFunctionData, encodePacked, erc20Abi, formatUnits, keccak256, parseAbi, parseUnits, type Address, type Hex } from "viem";

import { amountArg as amountOf, args, classify, fail, NETWORK, printForBankr, publicClient, readClient, tokenArg, wallet } from "./common.ts";

const WETH: Address = NETWORK.wrapped;
const ROUTER: Address = NETWORK.router;
const QUOTER: Address = NETWORK.quoter;
const PERMIT2: Address = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

const USAGE = "swap.ts buy|sell <token> <amount> [--slippage=bps]";
const [side, tokenRaw, amountRaw] = args;
if (side !== "buy" && side !== "sell") fail("MISSING_PARAM", `First argument must be buy or sell. Usage: ${USAGE}`);
const token = tokenArg(tokenRaw, USAGE);
// A sell can be a share of the wallet's balance ("50%"), as on the HTTP builder.
const sellPct = side === "sell" && /^\d+(\.\d+)?%$/.test(amountRaw ?? "") ? Number(amountRaw.slice(0, -1)) : null;
if (sellPct !== null && !(sellPct > 0 && sellPct <= 100)) fail("BAD_AMOUNT", `percent must be over 0 and at most 100: got "${amountRaw}".`);
let amountArg = sellPct !== null ? "" : amountOf(amountRaw, side === "buy" ? "amount of pair currency to spend" : "amount of coin to sell");
const slipRaw = Number(process.argv.find((a) => a.startsWith("--slippage="))?.split("=")[1] ?? "300");
if (!Number.isInteger(slipRaw) || slipRaw < 10 || slipRaw > 5000) fail("BAD_SLIPPAGE");
const slippage = BigInt(slipRaw);
const { address } = wallet();

const info = await readClient()
  .launchInfo(token)
  .catch((e) => (classify(e).code === "RPC_UNAVAILABLE" ? Promise.reject(e) : null));
if (!info) fail("NOT_A_COIN", `${token} on ${NETWORK.name}.`);
const quote = info.quote;
// Only a wrapped gas coin (WETH/WBNB) is paid and received as msg.value. Arc's USDC pair is an ERC-20: Permit2 path.
const isWeth = (a: Address) => NETWORK.nativePair && a.toLowerCase() === WETH.toLowerCase();

// Pool key: sorted currencies, dynamic fee flag, the hook, and the tick spacing that hashes to poolId.
const [currency0, currency1] = BigInt(token) < BigInt(quote) ? [token, quote] : [quote, token];
const keyAbi = [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }] as const;
const tickSpacing = [200, 60, 10, 100, 1].find((ts) => keccak256(encodeAbiParameters(keyAbi, [currency0, currency1, 0x800000, ts, info.hook])) === info.poolId);
if (tickSpacing === undefined) fail("INTERNAL", "Could not rebuild the pool key.");
const poolKey = { currency0, currency1, fee: 0x800000, tickSpacing, hooks: info.hook };

const tokenIn = side === "buy" ? quote : token;
const tokenOut = side === "buy" ? token : quote;
const decimalsOf = async (a: Address) => (isWeth(a) ? 18 : await publicClient.readContract({ address: a, abi: erc20Abi, functionName: "decimals" }));
const [inDec, outDec] = await Promise.all([decimalsOf(tokenIn), decimalsOf(tokenOut)]);
let amountIn: bigint;
if (sellPct !== null) {
  const balance = await publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [address] });
  amountIn = (balance * BigInt(Math.round(sellPct * 100))) / 10_000n;
  if (amountIn === 0n) fail("BAD_AMOUNT", `the wallet holds none of ${token}.`);
  amountArg = formatUnits(amountIn, inDec);
} else {
  amountIn = parseUnits(amountArg, inDec);
  if (amountIn === 0n) fail("BAD_AMOUNT", `"${amountArg}" is below the smallest unit (${inDec} decimals).`);
}
const zeroForOne = currency0.toLowerCase() === tokenIn.toLowerCase();

const keyTuple = [
  { name: "currency0", type: "address" },
  { name: "currency1", type: "address" },
  { name: "fee", type: "uint24" },
  { name: "tickSpacing", type: "int24" },
  { name: "hooks", type: "address" },
] as const;
const quoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "nonpayable",
    inputs: [{ name: "params", type: "tuple", components: [{ name: "poolKey", type: "tuple", components: keyTuple }, { name: "zeroForOne", type: "bool" }, { name: "exactAmount", type: "uint128" }, { name: "hookData", type: "bytes" }] }],
    outputs: [{ name: "amountOut", type: "uint256" }, { name: "gasEstimate", type: "uint256" }],
  },
] as const;
const { result } = await publicClient
  .simulateContract({ address: QUOTER, abi: quoterAbi, functionName: "quoteExactInputSingle", args: [{ poolKey, zeroForOne, exactAmount: amountIn, hookData: "0x" }] })
  .catch((e: unknown) => {
    if (classify(e).code === "RPC_UNAVAILABLE") throw e;
    // NotEnoughLiquidity (wrapped in UnexpectedRevertBytes, 0x6190b2b0 → 0x7a5ed734): the pool can't fill this input.
    // Bankr pools open holding only the coin, so a sell needs pair currency that buyers have put in.
    fail("NO_QUOTE", `${amountArg} ${side === "sell" ? "(not enough pair currency in the pool to buy it back)" : ""}`.trim());
  });
const minOut = (result[0] * (10_000n - slippage)) / 10_000n;
console.log(`quote: ${amountArg} in → ${formatUnits(result[0], outDec)} out (min ${formatUnits(minOut, outDec)}, slippage ${Number(slippage) / 100}%)`);

// Universal Router encoding.
const swap = encodeAbiParameters([{ type: "tuple", components: [{ name: "poolKey", type: "tuple", components: keyTuple }, { name: "zeroForOne", type: "bool" }, { name: "amountIn", type: "uint128" }, { name: "amountOutMinimum", type: "uint128" }, { name: "hookData", type: "bytes" }] }], [{ poolKey, zeroForOne, amountIn, amountOutMinimum: minOut, hookData: "0x" }]);
const v4 = (a: number[], p: Hex[]) => encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [encodePacked(a.map(() => "uint8"), a), p]);
const addrAmt = (a: Address, n: bigint) => encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [a, n]);
const THIS: Address = "0x0000000000000000000000000000000000000002";
const SENDER: Address = "0x0000000000000000000000000000000000000001";
let commands: Hex;
let inputs: Hex[];
let value = 0n;
if (isWeth(tokenIn)) {
  commands = encodePacked(["uint8", "uint8"], [0x0b, 0x10]);
  inputs = [addrAmt(THIS, amountIn), v4([0x06, 0x0b, 0x0f], [swap, encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "bool" }], [WETH, amountIn, false]), addrAmt(tokenOut, minOut)])];
  value = amountIn;
} else if (isWeth(tokenOut)) {
  commands = encodePacked(["uint8", "uint8"], [0x10, 0x0c]);
  inputs = [v4([0x06, 0x0c, 0x0e], [swap, addrAmt(tokenIn, amountIn), encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint256" }], [WETH, THIS, 0n])]), addrAmt(SENDER, minOut)];
} else {
  commands = encodePacked(["uint8"], [0x10]);
  inputs = [v4([0x06, 0x0c, 0x0f], [swap, addrAmt(tokenIn, amountIn), addrAmt(tokenOut, minOut)])];
}
const routerAbi = parseAbi(["function execute(bytes commands, bytes[] inputs, uint256 deadline) payable"]);
const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
const permit2Abi = parseAbi([
  "function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
]);

// Bankr wallet: print the approvals it still needs, then the swap.
const txs: Parameters<typeof printForBankr>[1] = [];
if (!isWeth(tokenIn)) {
  const allowance = await publicClient.readContract({ address: tokenIn, abi: erc20Abi, functionName: "allowance", args: [address, PERMIT2] });
  if (allowance < amountIn) txs.push({ step: "approve Permit2", to: tokenIn, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [PERMIT2, amountIn] }) });
  const [p2, exp] = await publicClient.readContract({ address: PERMIT2, abi: permit2Abi, functionName: "allowance", args: [address, tokenIn, ROUTER] });
  if (p2 < amountIn || exp < Math.floor(Date.now() / 1000) + 600)
    txs.push({ step: "allow the router via Permit2", to: PERMIT2, data: encodeFunctionData({ abi: permit2Abi, functionName: "approve", args: [tokenIn, ROUTER, amountIn, Math.floor(Date.now() / 1000) + 3600] }) });
}
txs.push({ step: side, to: ROUTER, data: encodeFunctionData({ abi: routerAbi, functionName: "execute", args: [commands, inputs, deadline] }), value, gas: 2_500_000n });
printForBankr(
  `${side} on Necrolock (${NETWORK.name}): ${amountArg} in → about ${formatUnits(result[0], outDec)} out (minimum ${formatUnits(minOut, outDec)}). Gas in ${NETWORK.native}. Quotes move: submit within a minute or run again.`,
  txs,
);
