// nest skill: what Nest has bought for a wallet, read straight from Nest's router on Base (its Invested events).
// Usage: node scripts/account.mjs <address>
import { NEST_ROUTER, NEST_ROUTER_FROM_BLOCK, STOCKS } from "./lib/markets.mjs";
import { addrWord, args, big, finish, isAddress, logs, rpc, strip0x, wordAt, INVESTED_TOPIC } from "./lib/chain.mjs";
import { short, usd } from "./lib/wallet.mjs";

const { rest } = args();
const wallet = rest[0];
if (!isAddress(wallet)) await finish({ ok: false, gate: "address", report: "Give the wallet address (0x…)." });
const found = await logs(NEST_ROUTER, [INVESTED_TOPIC, "0x" + addrWord(wallet)], NEST_ROUTER_FROM_BLOCK);
const times = new Map();
for (const b of new Set(found.map((l) => l.blockNumber))) times.set(b, Number(BigInt((await rpc("eth_getBlockByNumber", [b, false])).timestamp)) * 1000);
const buys = found.map((l) => {
  const d = strip0x(l.data), token = "0x" + strip0x(l.topics[2]).slice(24);
  const s = STOCKS.find((x) => x.token.toLowerCase() === token.toLowerCase());
  return { at: new Date(times.get(l.blockNumber)).toISOString(), ticker: s?.ticker ?? token, usdc: Number(big(wordAt(d, 0))) / 1e6, units: Number(big(wordAt(d, 1))) / 1e8, tx: l.transactionHash };
});
const byStock = {};
for (const b of buys) { byStock[b.ticker] ??= { usdc: 0, units: 0 }; byStock[b.ticker].usdc += b.usdc; byStock[b.ticker].units += b.units; }
const total = buys.reduce((s, b) => s + b.usdc, 0);
const name = (t) => short(STOCKS.find((s) => s.ticker === t)?.name ?? t);
await finish({
  ok: true, wallet, buys, byStock, total,
  report: buys.length
    ? `Nest has made ${buys.length} buy${buys.length === 1 ? "" : "s"} for this wallet, ${usd(total)} in all: ${Object.entries(byStock).map(([t, x]) => `${name(t)} ${usd(x.usdc)}`).join(", ")}. Latest: ${buys.at(-1).at.slice(0, 16).replace("T", " ")} UTC.`
    : "Nest has not bought anything for this wallet yet.",
  note: "Buys with new pay only (the router's Invested events). Rebalances, where Nest sells some of one stock to buy others, are not counted here.",
});
