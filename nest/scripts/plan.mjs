// nest skill: plan an invest or a rebalance toward an index for one wallet, and hand over the transactions.
// Usage: node scripts/plan.mjs <address> (--index ai | --mix NVDA:5,ANT:5 | --nest <nest wallet>) [--mode invest|rebalance] [--invest 50 | --share 25 --since <block> [--max 100] | --recover <tx hash,…>] [--trigger 500] [--min 1]
//   --mode invest      new money (--invest dollars of the wallet's USDC) goes to the members furthest below target
//   --share/--since    the new money is that percent of the USDC paid into the wallet from block --since on
//   --mode rebalance   when a member drifts more than --trigger basis points, sell what is over and buy what is under
//   --recover          after a rebalance stopped part way: invest what its mined transactions left as USDC (sale
//                      proceeds less the buys that went through), read from their receipts
// Prints one JSON object: { ok, wallet, confirm, report, trades, txs[], deadline, needsGas, since, next }. Sends nothing.
import { BUILDER_SUFFIX, NEST_ROUTER, STOCKS, SWAP_ROUTER, USDC } from "./lib/markets.mjs";
import { addrWord, args, big, finish, floorOut, head, intWord, isAddress, l1Fee, logs, rpc, SEL, simulate, strip0x, tx, uintWord, TRANSFER_TOPIC } from "./lib/chain.mjs";
import { allocate, plan, targetsOf, weightsOf } from "./lib/engine.mjs";
import { holdings, indexOf, market, mixOf, short, usd } from "./lib/wallet.mjs";
import { nestIndex, nestRule } from "./lib/nest.mjs";

const { flags, rest } = args();
const wallet = rest[0];
const fail = (gate, detail) => finish({ ok: false, gate, detail, report: detail });
if (!isAddress(wallet)) await fail("address", "Give the wallet address (0x…) to plan for.");
let index;
// An index by id, a mix (--mix NVDA:5,ANT:5), or a connected Nest's live rule read from Base (--nest 0x…).
try { index = flags.nest ? nestIndex(await nestRule(String(flags.nest), Number((await head()).time))) : flags.mix ? mixOf(flags.mix) : indexOf(flags.index); } catch (e) { await fail("index", e.message); }
const KNOWN = ["index", "mix", "nest", "mode", "invest", "share", "since", "max", "trigger", "min", "recover"];
const unknown = Object.keys(flags).filter((k) => !KNOWN.includes(k));
if (unknown.length) await fail("flags", `Unknown flag ${unknown.map((k) => "--" + k).join(", ")}. Flags: ${KNOWN.map((k) => "--" + k).join(" ")}.`);
if (flags.mode !== undefined && !["invest", "rebalance"].includes(flags.mode)) await fail("flags", "--mode is invest or rebalance.");
const mode = flags.mode === "rebalance" ? "rebalance" : "invest";
// Dollar amounts are read as exact USDC units (6 decimals), never through floating point.
const raw = (text) => { if (!/^\d+(\.\d{1,6})?$/.test(text)) return null; const [w, f = ""] = text.split("."); return BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, "0")); };
const investRaw = flags.invest === undefined ? 0n : raw(flags.invest);
const maxRaw = flags.max === undefined ? null : raw(flags.max);
const share = Number(flags.share ?? 0), trigger = Number(flags.trigger ?? 500);
const minTrade = Math.ceil(Number(flags.min ?? 1) * 100) / 100; // trades are whole cents: a minimum rounds up
if (investRaw === null || (flags.max !== undefined && maxRaw === null) || !(share >= 0 && share <= 100) || !(trigger >= 0) || !(minTrade >= 0.01)) await fail("flags", "--invest and --max are amounts in USDC (up to 6 decimals), --share 0 to 100, --trigger 0 or more, --min at least 0.01.");
if ([investRaw, flags.share, flags.recover].filter(Boolean).length > 1) await fail("flags", "Use one of --invest, --share or --recover.");
if (flags.share && maxRaw === null) await fail("flags", "--share needs --max: the most this pass may invest, as the user granted it.");
const targets = targetsOf(index);
// How reports name what is followed, and the flag that names it again (in the recover command).
const named = index.id === "nest" ? `your Nest's mix (${index.members.map((t) => `${t} ${Math.round(targets[t] * 100)}%`).join(", ")})` : index.id === "mix" ? `your Nest mix (${index.members.map((t) => `${t} ${Math.round(targets[t] * 100)}%`).join(", ")})` : `the ${index.name} index, equal weights`;
const follow = index.id === "nest" ? `--nest ${index.nest}` : index.id === "mix" ? `--mix ${index.members.map((t) => `${t}:${index.weights[t]}`).join(",")}` : `--index ${index.id}`;

// One block for the whole run: prices are judged at its time, and a --share scan ends at it.
const at = await head();
const m = await market(index.members, at.time);
const h = await holdings(wallet, m);
const usdcHeld = Number(h.usdc) / 1e6;

// Nest's rule on a schedule: invest `share`% of the USDC paid in from block --since through this run's block. Not
// counted: the wallet's own sales (paid by the pools or the swap router) and transfers from itself.
let cashRaw = investRaw, paidIn = null, since = null;
// --recover: the USDC a stopped rebalance's own mined transactions left in the wallet (what they brought in less what
// they spent), from their receipts, so a recovery never reaches USDC that was idle before the rebalance.
if (flags.recover) {
  if (mode !== "invest") await fail("flags", "--recover only invests; it never sells.");
  const hashes = [...new Set(String(flags.recover).split(",").map((x) => x.trim()).filter(Boolean))];
  if (!hashes.length || !hashes.every((x) => /^0x[0-9a-fA-F]{64}$/.test(x))) await fail("recover", "Give --recover the hashes of the stopped plan's mined transactions, comma separated.");
  const me = "0x" + addrWord(wallet), usdcAddr = USDC.toLowerCase();
  let net = 0n;
  for (const hash of hashes) {
    const r = await rpc("eth_getTransactionReceipt", [hash]);
    if (!r) await fail("recover", `Transaction ${hash} isn't mined yet (or the node can't see it). Try again shortly.`);
    if (r.from.toLowerCase() !== wallet.toLowerCase()) await fail("recover", `Transaction ${hash} wasn't sent by ${wallet}.`);
    if (r.status !== "0x1") continue; // a failed transaction moved nothing
    for (const l of r.logs) {
      if (l.address.toLowerCase() !== usdcAddr || l.topics[0] !== TRANSFER_TOPIC || l.topics.length !== 3) continue;
      if (l.topics[2].toLowerCase() === me) net += big(strip0x(l.data));
      if (l.topics[1].toLowerCase() === me) net -= big(strip0x(l.data));
    }
  }
  if (net <= 0n) await finish({ ok: true, wallet, report: "Nothing to recover: those transactions left no USDC from sales unspent.", trades: [], txs: [], next: "Nothing to submit." });
  cashRaw = net > h.usdc ? h.usdc : net;
}
if (flags.share) {
  const from = BigInt(flags.since ?? 0);
  if (!from || from > at.number) await fail("since", "Give --since <block>: the `since` the last pass returned (or the current block, to start).");
  // Not income: transfers from the wallet itself, the bundled pools or the swap router, and anything in a transaction
  // the wallet sent (its own trades and withdrawals, through any pool).
  const own = new Set([wallet, SWAP_ROUTER, ...STOCKS.map((s) => s.pool)].map((a) => strip0x(a).toLowerCase()));
  const received = (await logs(USDC, [TRANSFER_TOPIC, null, "0x" + addrWord(wallet)], from, at.number)).filter((l) => !own.has(strip0x(l.topics[1]).slice(24).toLowerCase()));
  const sender = new Map();
  for (const hash of new Set(received.map((l) => l.transactionHash))) {
    const from = (await rpc("eth_getTransactionByHash", [hash]))?.from;
    // An unread sender could be the wallet itself (a withdrawal or a sale): stop, and keep the old cursor.
    if (!from) await fail("sender", `Couldn't read who sent ${hash}; nothing was planned. Run this pass again shortly with the same --since.`);
    sender.set(hash, from.toLowerCase());
  }
  const inRaw = received.filter((l) => sender.get(l.transactionHash) !== wallet.toLowerCase()).reduce((s, l) => s + big(strip0x(l.data)), 0n);
  paidIn = Number(inRaw) / 1e6;
  cashRaw = (inRaw * BigInt(Math.round(share * 100))) / 10_000n;
  if (cashRaw > h.usdc) cashRaw = h.usdc;
  if (cashRaw > maxRaw) cashRaw = maxRaw; // --max: the most one pass may invest, as the user granted it
  since = (at.number + 1n).toString();
}
if (cashRaw > h.usdc) await fail("cash", `This wallet holds ${usd(usdcHeld)} USDC, less than the ${usd(Number(cashRaw) / 1e6)} to invest.`);
const cash = Number(cashRaw) / 1e6;
const gates = Object.fromEntries(Object.entries(m).map(([t, x]) => [t, x.gate]));
const p = plan({ values: h.values, cash, targets, mode, trigger, minTrade, gates });
const before = weightsOf(h.values, targets);

// Swaps expire in 30 minutes, or sooner if a member's Chainlink price would pass 4 days old first.
const traded = index.members.filter((t) => m[t].gate.buy || m[t].gate.sell); // a member with a shut gate is not traded
const oldest = Math.min(...traded.map((t) => m[t].ref.updatedAt || at.time), at.time);
const deadline = BigInt(Math.min(at.time + 30 * 60, oldest + 4 * 86_400));
const approve = (token, amount) => ({ to: token, data: SEL.approve + addrWord(SWAP_ROUTER) + uintWord(amount) });
// Slipstream exactInputSingle((tokenIn, tokenOut, tickSpacing, recipient, deadline, amountIn, amountOutMinimum, 0)),
// with Nest's builder code appended so Base credits the swap to Nest.
const swap = (tokenIn, tokenOut, tickSpacing, amountIn, minOut) => ({
  to: SWAP_ROUTER,
  data: SEL.exactInputSingle + addrWord(tokenIn) + addrWord(tokenOut) + intWord(tickSpacing) + addrWord(wallet) + uintWord(deadline) + uintWord(amountIn) + uintWord(minOut) + uintWord(0) + strip0x(BUILDER_SUFFIX),
});
const balOf = (token) => ({ to: token, data: SEL.balanceOf + addrWord(wallet) });
const outOf = (r) => big(strip0x(r.data));
const nameOf = (t) => short(m[t].stock.name);

// 1. Sells: whole units, never more than held, each with a floor at its Chainlink price less the band (rounded up).
const sells = [];
for (const s of p.sells) {
  const x = m[s.ticker], held = h.units[s.ticker];
  let units = BigInt(Math.floor((s.usd / x.price) * 1e8));
  if (units > held) units = held;
  if (units <= 0n) continue;
  const den = 100n * 10n ** BigInt(x.ref.decimals) * 10_000n;
  const oracleMin = (units * x.ref.answer * BigInt(10_000 - x.gate.band) + den - 1n) / den;
  if (oracleMin <= 0n) continue;
  sells.push({ ticker: s.ticker, units, oracleMin, token: x.stock.token, tickSpacing: x.stock.tickSpacing });
}
// Rehearse the sales one by one on live Base to learn each fill; each floor becomes the higher of Chainlink less the
// band and the rehearsed fill less 1%.
if (sells.length) {
  const calls = [balOf(USDC)];
  for (const s of sells) calls.push(approve(s.token, s.units), swap(s.token, USDC, s.tickSpacing, s.units, s.oracleMin), balOf(USDC));
  const r = await simulate(wallet, calls);
  const bad = r.findIndex((c) => !c.ok);
  if (bad >= 0) await fail("rehearsal", `A sale would fail on Base right now: ${r[bad].error}`);
  sells.forEach((s, i) => {
    const got = outOf(r[3 * i + 3]) - outOf(r[3 * i]);
    s.minUsdc = got * 99n / 100n > s.oracleMin ? got * 99n / 100n : s.oracleMin;
  });
}

// 2. Buys: never more than the new cash plus the least the sales are allowed to bring, so idle USDC is never touched.
const budgetRaw = cashRaw + sells.reduce((s, x) => s + x.minUsdc, 0n);
const picked = allocate(p.wants, Number(budgetRaw / 10_000n) / 100, minTrade); // whole cents, rounded down
const buys = [], refused = [];
for (const b of picked) {
  const x = m[b.ticker], amountIn = BigInt(Math.round(b.usd * 100)) * 10_000n;
  try { buys.push({ ticker: b.ticker, amountIn, floor: await floorOut(NEST_ROUTER, x.stock.pool, amountIn), token: x.stock.token, tickSpacing: x.stock.tickSpacing }); }
  catch { refused.push({ ticker: b.ticker, why: "Nest's router refused to price it" }); } // the router's refusal stands
}
const totalIn = buys.reduce((s, b) => s + b.amountIn, 0n);
if (totalIn > budgetRaw) await fail("budget", "The buys came to more than the budget; nothing was planned.");
// A rebalance never sells for buys that cannot happen: if refused floors or the smallest trade left the sales'
// proceeds unspent (beyond a cent a buy of rounding and the smallest trade), nothing is sold.
const slack = BigInt(Math.round(minTrade * 1e6)) + BigInt(buys.length + 1) * 10_000n;
if (sells.length && (!buys.length || budgetRaw - totalIn > slack)) {
  await fail("unmatched", `Not selling: some of the buys that would use the proceeds can't go through right now (${[...p.blocked, ...refused].map((b) => `${b.ticker}: ${b.why}`).join("; ") || "under the smallest trade"}).`);
}
const sellCalls = sells.flatMap((s) => [
  { ...approve(s.token, s.units), what: `Allow the swap router to take ${Number(s.units) / 1e8} ${s.ticker}c` },
  { ...swap(s.token, USDC, s.tickSpacing, s.units, s.minUsdc), what: `Sell ${Number(s.units) / 1e8} ${s.ticker}c for at least ${Number(s.minUsdc) / 1e6} USDC`, swap: true },
]);
const approveBuys = totalIn > 0n ? [{ ...approve(USDC, totalIn), what: `Allow the swap router to take ${Number(totalIn) / 1e6} USDC` }] : [];
// Rehearse the buys after the sales to learn each fill; each floor becomes the higher of the router's and the fill less 1%.
if (buys.length) {
  const calls = [...sellCalls, ...approveBuys];
  for (const b of buys) calls.push(balOf(b.token), swap(USDC, b.token, b.tickSpacing, b.amountIn, b.floor), balOf(b.token));
  const r = await simulate(wallet, calls);
  const bad = r.findIndex((c) => !c.ok);
  if (bad >= 0) await fail("rehearsal", `A buy would fail on Base right now: ${r[bad].error}`);
  const base = sellCalls.length + approveBuys.length;
  buys.forEach((b, i) => {
    const got = outOf(r[base + 3 * i + 2]) - outOf(r[base + 3 * i]);
    b.minOut = got * 99n / 100n > b.floor ? got * 99n / 100n : b.floor;
  });
}
const buyCalls = buys.map((b) => ({ ...swap(USDC, b.token, b.tickSpacing, b.amountIn, b.minOut), what: `Buy at least ${Number(b.minOut) / 1e8} ${b.ticker}c for ${Number(b.amountIn) / 1e6} USDC`, swap: true }));

const calls = [...sellCalls, ...approveBuys, ...buyCalls];
const left = [...p.blocked, ...refused];
const leftLine = left.length ? ` Left alone: ${left.map((b) => `${nameOf(b.ticker)} (${b.why})`).join("; ")}.` : "";
if (!calls.length) {
  const why = mode === "rebalance" && !p.rebalancing ? `Every member is within ${trigger / 100} points of its target (largest gap ${p.drift / 100} points).` : "Nothing to buy or sell at these prices.";
  await finish({ ok: true, wallet, report: `${named[0].toUpperCase()}${named.slice(1)}: nothing to do. ${why}${leftLine}`, trades: [], txs: [], drift: p.drift, before, paidIn, since, next: "Nothing to submit." });
}

// 3. Gas: each call's real use at a generous limit, then the limit handed over (Aerodrome's hook needs about 250k
// spare at the end of a swap, so swaps get 400k on top), then the whole sequence rehearsed again at those limits.
const wide = await simulate(wallet, calls.map((c) => ({ ...c, gas: 8_000_000n })));
const firstBad = wide.findIndex((c) => !c.ok);
if (firstBad >= 0) await fail("rehearsal", `Step ${firstBad + 1} (${calls[firstBad].what}) would fail on Base right now: ${wide[firstBad].error}`);
const limits = wide.map((c, i) => (calls[i].swap ? c.gasUsed + 400_000n : (c.gasUsed * 3n) / 2n + 20_000n));
const tight = await simulate(wallet, [...calls.map((c, i) => ({ ...c, gas: limits[i] })), ...index.members.map((t) => balOf(m[t].stock.token))]);
const tightBad = tight.slice(0, calls.length).findIndex((c) => !c.ok);
if (tightBad >= 0) await fail("rehearsal", `Step ${tightBad + 1} (${calls[tightBad].what}) fails at its gas limit: ${tight[tightBad].error}`);
const afterValues = Object.fromEntries(index.members.map((t, i) => [t, (Number(outOf(tight[calls.length + i])) / 1e8) * m[t].price]));
const after = weightsOf(afterValues, targets);

// Gas in ETH: twice today's L2 price, plus Base's L1 data fee for each transaction.
const gasPrice = BigInt(await rpc("eth_gasPrice", []));
const l1 = (await Promise.all(calls.map((c) => l1Fee(c.data).catch(() => 10n ** 13n)))).reduce((s, f) => s + f, 0n); // unread: assume a high 0.00001 ETH
const gasWei = limits.reduce((s, g) => s + g, 0n) * gasPrice * 2n + l1 * 2n;
const needsGas = h.eth < gasWei;
const trades = [
  ...sells.map((s) => ({ side: "sell", ticker: s.ticker, units: s.units, usd: (Number(s.units) / 1e8) * m[s.ticker].price, minUsdc: s.minUsdc })),
  ...buys.map((b) => ({ side: "buy", ticker: b.ticker, usd: Number(b.amountIn) / 1e6, minUnits: b.minOut })),
];
const sold = trades.filter((t) => t.side === "sell"), bought = trades.filter((t) => t.side === "buy");
const words = [sold.length && `sell ${sold.map((t) => `${usd(t.usd)} of ${nameOf(t.ticker)} (for at least ${usd(Number(t.minUsdc) / 1e6)})`).join(" and ")}`, bought.length && `buy ${bought.map((t) => `${usd(t.usd)} of ${nameOf(t.ticker)}`).join(" and ")}`].filter(Boolean).join(", then ");
const pct = (w) => Object.entries(w).map(([t, v]) => `${t} ${(v * 100).toFixed(0)}%`).join(", ");
await finish({
  ok: true,
  wallet,
  confirm: `From wallet ${wallet}: ${mode === "rebalance" ? "rebalance" : "invest"} toward ${named}: ${words}? ${calls.length} transactions; each sale refuses less than its "at least", each buy a price more than 1% worse than its rehearsal. yes/no`,
  report: `${named[0].toUpperCase()}${named.slice(1)}. Now: ${pct(before)}. After: ${pct(after)}.${leftLine} Each swap's floor was set at planning time: the higher of Chainlink less ${[...new Set(Object.values(m).map((x) => x.gate.band / 100))].join("% or ")}% and the rehearsed price less 1%. Every swap carries Nest's builder code.`,
  trades,
  txs: calls.map((c, i) => tx(c.to, c.data, limits[i], c.what)),
  deadline: Number(deadline), gasEth: Number(gasWei) / 1e18, needsGas, drift: p.drift, before, after, paidIn, since,
  // If a buy fails after the sales went through, the proceeds sit as USDC that a plan never touches by itself; a
  // second rebalance would sell again. The recovery invests what this plan's mined transactions left unspent, read
  // from their receipts: fill in the hashes of every tx of this plan that was mined (see SKILL.md).
  recover: sells.length ? `node scripts/plan.mjs ${wallet} ${follow} --recover <hashes of this plan's mined txs, comma separated>` : null,
  next: needsGas
    ? "Stop: this wallet holds too little ETH for gas. Ask the user to add a little ETH on Base (or to approve swapping $1 of USDC to ETH), then run this script again."
    : "Check the signing wallet is `wallet`. Then submit the txs in order, one at a time, unchanged, each with its gas; before each swap run scripts/check.mjs on it. Wait for each to be mined and succeed before the next. If one fails, stop and report; do not rerun it automatically.",
});
