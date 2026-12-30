// nest skill: what a wallet holds in stock tokens and USDC, and how far it is from an index.
// Usage: node scripts/portfolio.mjs <address> [--index ai | --mix NVDA:5,ANT:5 | --nest <nest wallet>]
import { STOCKS } from "./lib/markets.mjs";
import { args, finish, head, isAddress } from "./lib/chain.mjs";
import { driftBps, targetsOf, weightsOf } from "./lib/engine.mjs";
import { holdings, indexOf, market, mixOf, short, usd } from "./lib/wallet.mjs";
import { nestIndex, nestRule } from "./lib/nest.mjs";

const { flags, rest } = args();
const wallet = rest[0];
if (!isAddress(wallet)) await finish({ ok: false, gate: "address", report: "Give the wallet address (0x…)." });
const m = await market(STOCKS.map((s) => s.ticker), (await head()).time);
const h = await holdings(wallet, m);
const held = Object.keys(m).filter((t) => h.units[t] > 0n).map((t) => ({ ticker: t, name: short(m[t].stock.name), units: Number(h.units[t]) / 1e8, value: h.values[t] }));
const stocks = held.reduce((s, x) => s + x.value, 0), usdc = Number(h.usdc) / 1e6;
const out = { ok: true, wallet, usdc, eth: Number(h.eth) / 1e18, stocks, held };
let line = `${usd(usdc)} USDC and ${usd(stocks)} in stock tokens${held.length ? `: ${held.map((x) => `${x.name} ${usd(x.value)}`).join(", ")}` : ""}.`;
if (flags.index || flags.mix || flags.nest) {
  let index;
  try { index = flags.nest ? nestIndex(await nestRule(String(flags.nest), Number((await head()).time))) : flags.mix ? mixOf(flags.mix) : indexOf(flags.index); } catch (e) { await finish({ ok: false, gate: "index", report: e.message }); }
  const targets = targetsOf(index), w = weightsOf(h.values, targets);
  out.index = { id: index.id, weights: w, drift: driftBps(h.values, targets) };
  const outside = held.filter((x) => !index.members.includes(x.ticker));
  line += ` Against ${index.id === "nest" ? "your Nest's mix" : index.id === "mix" ? "your Nest mix" : `the ${index.name} index`}: ${index.members.map((t) => `${t} ${(w[t] * 100).toFixed(0)}% (target ${(targets[t] * 100).toFixed(0)}%)`).join(", ")}; largest gap ${(out.index.drift / 100).toFixed(1)} points.${outside.length ? ` Held outside the index: ${outside.map((x) => x.ticker).join(", ")}.` : ""}`;
}
await finish({ ...out, report: line });
