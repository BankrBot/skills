#!/usr/bin/env node
// Checks the transactions Afterbook's trade route returned, before the Bankr wallet sends them.
// It decodes the calldata itself and compares it with what the user confirmed. It never trusts the
// answer's own `check` summary. Plain node >= 18, no dependencies, no network, no keys; it signs and
// sends nothing. Exit 0 = every check passed, 1 = do not send, 2 = bad arguments.
//
//   node check-trade.mjs --answer trade.json --wallet 0x... --symbol NVDAc --side buy \
//     --max-in 100 --min-out 0.741 --max-usd 500 --day-usd 500 --spent-usd 0
//
// --max-in    the most the user agreed to spend (USDC for a buy, stock tokens for a sell)
// --min-out   the least the user agreed to receive for all of --max-in (scaled if the trade is smaller)
// --max-usd   the user's limit for one trade, in USD
// --day-usd   the user's limit for 24 hours, in USD
// --spent-usd what this wallet already traded through Afterbook in the last 24 hours, in USD

import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Pinned here on purpose: a value from a web page or an API answer never replaces these.
export const ROUTER = "0x6131b5fae19ea4f9d964eac0408e4408b66337b5"; // KyberSwap MetaAggregationRouterV2
export const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
export const BUILDER_SUFFIX = "62635f68656267363174340b0080218021802180218021802180218021"; // bc_hebg61t4
const CHAIN_ID = 8453;
const MAX_TRADE_USD = 25_000;
const MIN_SECONDS_LEFT = 30;
const MAX_SECONDS_LEFT = 180;
const TOKENS = JSON.parse(readFileSync(new URL("./tokens.json", import.meta.url), "utf8")).tokens;

/** "1.5" with 6 decimals -> 1500000n; null when it is not a plain decimal that fits. */
export function toUnits(text, decimals) {
  const m = /^(\d{1,15})(?:\.(\d+))?$/.exec(String(text));
  if (!m || (m[2] ?? "").length > decimals) return null;
  return BigInt(m[1] + (m[2] ?? "").padEnd(decimals, "0"));
}
const fromUnits = (raw, decimals) => {
  const s = raw.toString().padStart(decimals + 1, "0");
  return `${s.slice(0, -decimals)}.${s.slice(-decimals)}`.replace(/\.?0+$/, "");
};

/** A strict ABI reader over the arguments (the hex after the selector). Offsets are in bytes. */
function reader(hex) {
  const size = hex.length / 2;
  const word = (at) => {
    if (!Number.isSafeInteger(at) || at < 0 || at + 32 > size) throw new Error("calldata is cut short");
    return BigInt("0x" + hex.slice(at * 2, at * 2 + 64));
  };
  const small = (at) => {
    const n = word(at);
    if (n > BigInt(size)) throw new Error("calldata has an offset or length outside itself");
    return Number(n);
  };
  const address = (at) => {
    const n = word(at);
    if (n >> 160n) throw new Error("calldata has a malformed address");
    return "0x" + n.toString(16).padStart(40, "0");
  };
  const list = (at, read) => {
    const n = small(at);
    if (at + 32 + n * 32 > size) throw new Error("calldata is cut short");
    return Array.from({ length: n }, (_, i) => read(at + 32 + i * 32));
  };
  return { word, small, address, list };
}

/** The router call's swap description: what the transaction really does. Throws when it is not one. */
export function decodeSwap(data) {
  const selector = data.slice(0, 10);
  const r = reader(data.slice(10));
  let desc;
  if (selector === "0xe21fd0e9") {
    const execution = r.small(0); // swap(SwapExecutionParams)
    desc = execution + r.small(execution + 96);
  } else if (selector === "0x8af033fb") {
    desc = r.small(32); // swapSimpleMode(address, SwapDescriptionV2, bytes, bytes)
  } else throw new Error("not a KyberSwap router swap");
  const at = (i) => desc + i * 32;
  const inner = (i) => desc + r.small(at(i));
  return {
    srcToken: r.address(at(0)),
    dstToken: r.address(at(1)),
    srcReceivers: r.list(inner(2), r.address),
    srcAmounts: r.list(inner(3), r.word),
    feeReceivers: r.list(inner(4), r.address),
    feeAmounts: r.list(inner(5), r.word),
    dstReceiver: r.address(at(6)),
    amount: r.word(at(7)),
    minReturnAmount: r.word(at(8)),
    flags: r.word(at(9)),
    permitLength: r.small(inner(10)),
  };
}

/** Every check. Returns { ok, problems, terms, submit }; `submit` is null unless everything passed. */
export function checkTrade(answer, want, now = Date.now()) {
  const problems = [];
  const must = (ok, what) => void (ok || problems.push(what));
  const done = (terms = null, submit = null) => ({ ok: problems.length === 0, problems, terms, submit: problems.length ? null : submit });

  const token = Object.hasOwn(TOKENS, want.symbol) ? TOKENS[want.symbol] : null;
  const wallet = String(want.wallet).toLowerCase();
  must(token, `${want.symbol} is not in this skill's pinned token list`);
  must(/^0x[0-9a-f]{40}$/.test(wallet), "the wallet is not an address");
  must(want.side === "buy" || want.side === "sell", "the side must be buy or sell");
  if (problems.length) return done();

  const buy = want.side === "buy";
  const tokenIn = buy ? USDC : token.address.toLowerCase();
  const tokenOut = buy ? token.address.toLowerCase() : USDC;
  const [inDecimals, outDecimals] = buy ? [6, token.decimals] : [token.decimals, 6];
  const maxIn = toUnits(want.maxIn, inDecimals);
  const minOut = toUnits(want.minOut, outDecimals);
  must(maxIn > 0n, `--max-in must be a positive amount with at most ${inDecimals} decimals`);
  must(minOut > 0n, `--min-out must be a positive amount with at most ${outDecimals} decimals`);
  for (const k of ["maxUsd", "dayUsd", "spentUsd"]) must(Number.isFinite(want[k]) && want[k] >= 0, `${k} must be a number, 0 or more`);
  if (problems.length) return done();

  const txs = Array.isArray(answer?.transactions) ? answer.transactions : [];
  const steps = txs.map((t) => t?.step).join(",");
  must(steps === "swap" || steps === "approve,swap", "the answer must hold one swap, or one approval then one swap, and nothing else");
  for (const t of txs) {
    const good = typeof t?.data === "string" && /^0x([0-9a-f]{2})+$/i.test(t.data);
    must(good, `the ${t?.step} data is not whole hex bytes`);
    if (!good) continue;
    must(t.dataLength === t.data.length, `the ${t.step} data was cut or changed (dataLength)`);
    must(t.data.toLowerCase().endsWith(BUILDER_SUFFIX), `the ${t.step} does not end with Afterbook's Builder Code`);
    must(String(t.value) === "0", `the ${t.step} sends ETH`);
    must(t.chainId === CHAIN_ID, `the ${t.step} is not on Base`);
    must(t.gas === undefined || /^[1-9]\d{4,7}$/.test(String(t.gas)), `the ${t.step} has an odd gas limit`);
  }
  if (problems.length) return done();

  const swapTx = txs.at(-1);
  must(String(swapTx.to).toLowerCase() === ROUTER, "the swap does not go to the KyberSwap router");
  let s;
  try {
    s = decodeSwap(swapTx.data.toLowerCase());
  } catch (e) {
    must(false, `the swap does not decode: ${e.message}`);
    return done();
  }
  must(s.srcToken === tokenIn, "the swap spends a different token");
  must(s.dstToken === tokenOut, "the swap buys a different token");
  must(s.dstReceiver === wallet, "the swap pays a different wallet");
  must(s.amount > 0n && s.amount <= maxIn, "the swap spends more than the user confirmed");
  must(s.minReturnAmount > 0n && s.minReturnAmount * maxIn >= minOut * s.amount, "the swap accepts less than the user confirmed");
  must(s.srcReceivers.length === s.srcAmounts.length && s.srcAmounts.reduce((a, b) => a + b, 0n) <= s.amount, "the swap's split amounts add up to more than it spends");
  must(s.feeReceivers.length === 0 && s.feeAmounts.length === 0, "the swap pays a fee to someone");
  must(s.permitLength === 0, "the swap carries a permit");

  if (txs.length === 2) {
    const a = txs[0];
    const expected = "0x095ea7b3" + ROUTER.slice(2).padStart(64, "0") + s.amount.toString(16).padStart(64, "0") + BUILDER_SUFFIX;
    must(String(a.to).toLowerCase() === tokenIn, "the approval is for a different token");
    must(a.data.toLowerCase() === expected, "the approval is not for exactly the swap's amount to the KyberSwap router");
  }

  // USD value: the USDC spent, or for a sell its minimum plus the route's 1% slippage ceiling.
  const usd = buy ? Number(s.amount) / 1e6 : Number(s.minReturnAmount) / 1e6 / 0.99;
  must(usd <= Math.min(want.maxUsd, MAX_TRADE_USD), "the trade is over the limit for one trade");
  must(want.spentUsd + usd <= want.dayUsd, "the trade would pass the limit for 24 hours");

  const secondsLeft = Math.floor((Date.parse(answer.validUntil) - now) / 1000);
  must(secondsLeft >= MIN_SECONDS_LEFT, "too little time is left before validUntil");
  must(secondsLeft <= MAX_SECONDS_LEFT, "validUntil is further away than this route allows");

  const terms = {
    wallet: want.wallet,
    spend: `${fromUnits(s.amount, inDecimals)} ${buy ? "USDC" : want.symbol}`,
    receiveAtLeast: `${fromUnits(s.minReturnAmount, outDecimals)} ${buy ? want.symbol : "USDC"}`,
    approval: txs.length === 2 ? "exactly the amount spent, KyberSwap router only" : "none needed",
    swapFee: "none",
    usd: Math.round(usd * 100) / 100,
    gasLimits: txs.map((t) => `${t.step}: ${t.gas ?? "not given"}`),
    validUntil: answer.validUntil,
    secondsLeft,
  };
  // What to submit, copied by code so no hex is ever retyped. Add `nonce` as SKILL.md says.
  const submit = txs.map((t) => ({ step: t.step, transaction: { to: t.to, chainId: CHAIN_ID, value: "0", data: t.data, ...(t.gas ? { gas: String(t.gas) } : {}) } }));
  return done(terms, submit);
}

function main(argv) {
  const names = ["answer", "wallet", "symbol", "side", "max-in", "min-out", "max-usd", "day-usd", "spent-usd"];
  const usage = (why) => {
    console.error(`${why}. Needs: ${names.map((n) => `--${n}`).join(" ")}`);
    process.exit(2);
  };
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].replace(/^--/, "");
    if (!argv[i].startsWith("--") || !names.includes(name) || name in args || argv[i + 1] === undefined) usage(`bad argument ${argv[i]}`);
    args[name] = argv[i + 1];
  }
  const missing = names.filter((n) => !(n in args) || args[n].trim() === "");
  if (missing.length) usage(`missing ${missing.join(", ")}`);
  let answer;
  try {
    answer = JSON.parse(readFileSync(args.answer, "utf8"));
  } catch {
    usage("--answer is not a readable JSON file");
  }
  const result = checkTrade(answer, {
    wallet: args.wallet, symbol: args.symbol, side: args.side, maxIn: args["max-in"], minOut: args["min-out"],
    maxUsd: Number(args["max-usd"]), dayUsd: Number(args["day-usd"]), spentUsd: Number(args["spent-usd"]),
  });
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
