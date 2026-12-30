// nest skill: buy stock for the user's Nest wallet from this agent's seat. The Nest wallet approved this agent in its
// Nest app (the Bankr button); the buy spends the Nest wallet's own USDC under the rule it signed, and the stock lands in the
// Nest wallet. Nest's contracts hold the agent to that rule: only its picks, within its weekly limit, at no worse than
// the Chainlink floor, never to any other address. This agent pays only the gas.
// Usage: node scripts/seat.mjs <agent wallet> --nest <nest wallet> --invest <usd> [--min 1]
// Prints one JSON object: { ok, wallet, confirm, report, trades, txs[], needsGas, next }. Sends nothing.
import { BUILDER_SUFFIX, NEST_AGENTS, NEST_ROUTER } from "./lib/markets.mjs";
import { addrWord, args, big, call, finish, floorOut, head, isAddress, l1Fee, rpc, simulate, strip0x, tx, word, INVESTED_TOPIC } from "./lib/chain.mjs";
import { allocate, plan, targetsOf } from "./lib/engine.mjs";
import { holdings, market, short, stockOf, usd } from "./lib/wallet.mjs";
import { nestIndex, nestRule, seatInvestData } from "./lib/nest.mjs";

const RIGHTS_SEL = "98d2918d", OPERATOR_SEL = "570ca735";
const WHY = {
  "3d693ada": "This wallet has no seat on that Nest (or no right to invest). In the Nest app, tap Bankr and approve it.",
  cad40be4: "That stock is not one of the Nest's picks.",
  "2746152a": "A pool was too far from the Chainlink price. Nothing was bought.",
  "1309a563": "Nest has paused buying. Nothing was bought.",
  "20aae256": "A pool could not fill the buy in full. Nothing was bought.",
  fd1ebc88: "That is more than is left of the Nest's weekly limit. Try a smaller amount, or after the week resets.",
  "282b9f97": "The Nest's rule is not approved on Base. Nothing was bought.",
  "706222a6": "A Chainlink price is too old (markets closed). Nothing was bought.",
};
const why = (err) => WHY[strip0x(String(err ?? "")).slice(0, 8)] ?? `Refused: ${err}`;

const { flags, rest } = args();
const agent = rest[0], nest = String(flags.nest ?? "");
const fail = (gate, detail) => finish({ ok: false, gate, detail, report: detail });
if (!isAddress(agent) || !isAddress(nest)) await fail("address", "Give this agent's wallet (0x…) and --nest <the Nest wallet>.");
if (!NEST_AGENTS) await fail("seat", "Nest's agent seats are not live yet. Nothing to do.");
const amount = /^\d+(\.\d{1,6})?$/.test(flags.invest ?? "") ? Number(flags.invest) : NaN;
const minTrade = Math.ceil(Number(flags.min ?? 1) * 100) / 100;
if (!(amount >= minTrade)) await fail("flags", `--invest is the dollars of the Nest wallet's USDC to invest, at least ${usd(minTrade)}.`);

const at = await head();
const word0 = async (to, data) => big(strip0x(await call(to, data)).slice(0, 64));
if ((await word0(NEST_ROUTER, OPERATOR_SEL)).toString(16).padStart(40, "0") !== strip0x(NEST_AGENTS).toLowerCase())
  await fail("seat", "Nest has not switched to agent seats yet. Nothing to do.");
if (((await word0(NEST_AGENTS, RIGHTS_SEL + addrWord(nest) + addrWord(agent))) & 1n) === 0n)
  await fail("seat", `This wallet (${agent}) has no seat on Nest ${nest}. In the Nest app, tap Bankr and approve ${agent}.`);
let rule;
try { rule = await nestRule(nest, at.time); } catch (e) { await fail("rule", e.message); }
const index = nestIndex(rule), targets = targetsOf(index);
const m = await market(index.members, at.time);
const [h, mine] = await Promise.all([holdings(nest, m), rpc("eth_getBalance", [agent, "latest"]).then(BigInt)]);
if (Number(h.usdc) / 1e6 < amount) await fail("cash", `The Nest wallet holds ${usd(Number(h.usdc) / 1e6)} USDC, less than ${usd(amount)}.`);

// New money goes to the picks furthest below their weight, as Nest's own buys do.
const gates = Object.fromEntries(Object.entries(m).map(([t, x]) => [t, x.gate]));
const p = plan({ values: h.values, cash: amount, targets, mode: "invest", minTrade, gates });
const buys = allocate(p.wants, amount, minTrade).filter((b) => b.usd > 0);
if (!buys.length) await fail("plan", p.blocked.length ? `Nothing can be bought now: ${p.blocked.map((b) => `${b.ticker} (${b.why})`).join(", ")}.` : `Nothing to buy for ${usd(amount)}: each pick would get under ${usd(minTrade)}.`);
const legsOf = async (outs) => Promise.all(buys.map(async (b, i) => {
  const s = stockOf(b.ticker), usdcIn = BigInt(Math.round(b.usd * 100)) * 10_000n, floor = await floorOut(NEST_ROUTER, s.pool, usdcIn);
  const near = outs ? (outs[i] * 99n) / 100n : 0n; // 1% under the rehearsed fill, never under the router's own floor
  return { pool: s.pool, usdcIn, minOut: near > floor ? near : floor };
}));

const pm = rule.permission;
const memo = word(Buffer.from(`seat ${at.number}`).toString("hex").padEnd(64, "0"));
const encode = (legs) => seatInvestData(pm, legs, memo) + strip0x(BUILDER_SUFFIX); // Base credits the buy to Nest
const outsOf = (r) => (r.logs ?? []).filter((l) => l.topics[0] === INVESTED_TOPIC).map((l) => big(strip0x(l.data).slice(64, 128)));

// Rehearse at the floors to see the real fills, then again at 1% under them with the gas limit handed over.
const first = await rpc("eth_simulateV1", [{ blockStateCalls: [{ calls: [{ from: agent, to: NEST_AGENTS, data: encode(await legsOf(null)), gas: "0x7a1200" }] }], validation: false }, "latest"]);
const c1 = first[0].calls[0];
if (c1.status !== "0x1") await fail("rehearsal", why(c1.error?.data ?? c1.returnData));
const legs = await legsOf(outsOf(c1));
const data = encode(legs);
const [check] = await simulate(agent, [{ to: NEST_AGENTS, data, gas: BigInt(c1.gasUsed) + 400_000n }]);
if (!check.ok) await fail("rehearsal", why(check.error));
const gas = BigInt(c1.gasUsed) + 400_000n; // Aerodrome's swap hook wants headroom left at the end of each swap
const gasWei = gas * BigInt(await rpc("eth_gasPrice", [])) * 2n + (await l1Fee(data).catch(() => 10n ** 13n)) * 2n;
const needsGas = mine < gasWei;
const words = buys.map((b) => `${usd(b.usd)} of ${short(stockOf(b.ticker).name)}`).join(" and ");

await finish({
  ok: true, wallet: agent, nest,
  confirm: `From wallet ${agent}, for your Nest ${nest.slice(0, 6)}…${nest.slice(-4)}: buy ${words} with the Nest's own USDC? The stock lands in your Nest. 1 transaction; you pay only the gas. yes/no`,
  report: `Ready: ${words} for Nest ${nest.slice(0, 6)}…${nest.slice(-4)}, each at no worse than 1% under the rehearsed price and never under the Chainlink floor.`,
  trades: buys, txs: [tx(NEST_AGENTS, data, gas, `buy ${words} for the Nest wallet`)], gasEth: Number(gasWei) / 1e18, needsGas,
  next: needsGas
    ? "Stop: this wallet holds too little ETH for gas. Ask the user to add a little ETH on Base, then run this script again."
    : "Check the signing wallet is `wallet`. Submit the one tx unchanged, with its gas. When it is mined, report what landed in the Nest with portfolio --nest.",
});
