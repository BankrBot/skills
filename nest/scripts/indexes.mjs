// nest skill: the indexes, their members, and whether each member can be traded right now.
// Usage: node scripts/indexes.mjs
import { INDEXES } from "./lib/markets.mjs";
import { finish, head } from "./lib/chain.mjs";
import { market, short, usd } from "./lib/wallet.mjs";

const m = await market([...new Set(INDEXES.flatMap((i) => i.members))], (await head()).time);
const indexes = INDEXES.map((i) => ({
  id: i.id, name: i.name, weighting: "equal",
  members: i.members.map((t) => ({ ticker: t, name: short(m[t].stock.name), weight: 1 / i.members.length, price: m[t].price, chainlink: m[t].ref.price, tradable: m[t].gate.buy && m[t].gate.sell, why: m[t].gate.why })),
}));
await finish({
  ok: true,
  indexes,
  report: indexes.map((i) => `${i.name} (${i.id}): ${i.members.map((x) => `${x.name} ${usd(x.price)}${x.tradable ? "" : " (paused: " + x.why + ")"}`).join(", ")}, equal weights.`).join("\n"),
});
