// nest skill: the engine. Pure math, no chain access, so it can be tested and reused by Nest's app.
// Values are US dollars at the pool price; weights are fractions that sum to 1 over an index's members.

/**
 * Nest's price policy, the same as its router's floor: a Chainlink feed updated within 6 hours allows a trade 3% away
 * from its price, one up to 4 days old (a weekend) 8%, and an older feed allows nothing. Returns basis points or null.
 */
export function bandBps(ageSeconds) {
  if (!(ageSeconds >= 0) || ageSeconds > 4 * 86_400) return null; // a round from the future is not trusted either
  return ageSeconds <= 6 * 3_600 ? 300 : 800;
}

/** May this stock be bought or sold now: a valid Chainlink price, and its pool price within the band of it. */
export function gate(poolPrice, ref) {
  const band = ref.price > 0 && poolPrice > 0 ? bandBps(ref.age) : null;
  const premium = ref.price > 0 ? poolPrice / ref.price - 1 : NaN;
  if (band === null) return { buy: false, sell: false, premium, band, why: ref.price > 0 ? "its Chainlink price is out of date" : "its Chainlink price is not valid" };
  // The boundary is included, with only float noise forgiven (97 against 100 divides to -3.0000000000000027%);
  // 103.000049 against 100 is over 3% and refused.
  const limit = band / 10_000, noise = 1e-12;
  const buy = premium <= limit + noise, sell = premium >= -limit - noise;
  const bps = premium * 10_000;
  const why = buy && sell ? null : !buy ? `its pool is ${(bps / 100).toFixed(2)}% above Chainlink (limit ${band / 100}%)` : `its pool is ${(-bps / 100).toFixed(2)}% below Chainlink (limit ${band / 100}%)`;
  return { buy, sell, premium, band, why };
}

/** Target shares over an index's members: its weights if it has them (a Nest mix), otherwise equal. */
export const targetsOf = (index) => {
  const w = (m) => index.weights?.[m] ?? 1, total = index.members.reduce((s, m) => s + w(m), 0);
  return Object.fromEntries(index.members.map((m) => [m, w(m) / total]));
};

/** Each member's share of what the wallet holds in the index's members (0 when it holds none). */
export function weightsOf(values, targets) {
  const total = Object.keys(targets).reduce((s, t) => s + (values[t] ?? 0), 0);
  return Object.fromEntries(Object.keys(targets).map((t) => [t, total ? (values[t] ?? 0) / total : 0]));
}

/** The largest gap between a member's weight and its target, in basis points. */
export function driftBps(values, targets) {
  const w = weightsOf(values, targets);
  return Math.round(Math.max(0, ...Object.keys(targets).map((t) => Math.abs(w[t] - targets[t]))) * 10_000);
}

/**
 * What to sell and what each member still wants, for `cash` new dollars and the wallet's `values`.
 * mode "invest": buys only, new money goes where the index is furthest below target (nothing is sold).
 * mode "rebalance": when some member drifts more than `trigger` basis points, overweight members are sold toward
 * target, but never more than the underweight members that can be bought now will take (beyond the new cash):
 * a rebalance never just moves stock to cash. Stocks outside the index are left alone.
 * A trade under `minTrade` dollars is skipped; a member whose gate is shut is left where it is.
 */
export function plan({ values, cash = 0, targets, mode = "invest", trigger = 500, minTrade = 1, gates = {} }) {
  const members = Object.keys(targets);
  const total = members.reduce((s, t) => s + (values[t] ?? 0), 0) + cash;
  const drift = driftBps(values, targets);
  const blocked = members.filter((t) => gates[t] && (!gates[t].buy || !gates[t].sell)).map((t) => ({ ticker: t, why: gates[t].why }));
  const wants = members
    .map((t) => ({ ticker: t, usd: Math.max(0, total * targets[t] - (values[t] ?? 0)) }))
    .filter((w) => w.usd >= minTrade && (gates[w.ticker]?.buy ?? true));
  const rebalancing = mode === "rebalance" && drift > trigger;
  const sells = [];
  if (rebalancing) {
    const over = members
      .map((t) => ({ ticker: t, usd: (values[t] ?? 0) - total * targets[t] }))
      .filter((o) => o.usd >= minTrade && (gates[o.ticker]?.sell ?? true));
    const room = Math.max(0, wants.reduce((s, w) => s + w.usd, 0) - cash); // what the buys can take beyond the new cash
    const scale = Math.min(1, room / (over.reduce((s, o) => s + o.usd, 0) || 1));
    for (const o of over) if (o.usd * scale >= minTrade) sells.push({ ticker: o.ticker, usd: o.usd * scale });
  }
  const hold = !rebalancing && cash < minTrade;
  return { drift, rebalancing, hold, sells, wants, blocked, total };
}

/**
 * Spreads a dollar budget over what each member wants, in proportion, in whole cents, and drops buys under
 * `minTrade` (their share goes to the others; if every buy is too small, the budget goes to the member furthest
 * behind). Never spends more than the budget, and always ends.
 */
export function allocate(wants, budget, minTrade = 1) {
  const cents = Math.floor(budget * 100 + 1e-6), min = Math.round(minTrade * 100);
  let list = wants.filter((w) => w.usd > 0).map((w) => ({ ticker: w.ticker, want: Math.floor(w.usd * 100 + 1e-6) }));
  while (list.length && cents >= min) {
    const want = list.reduce((s, w) => s + w.want, 0);
    const buys = list.map((w) => ({ ticker: w.ticker, c: want <= cents ? w.want : Math.floor((w.want * cents) / want) }));
    const small = buys.filter((b) => b.c < min);
    if (!small.length) return buys.filter((b) => b.c > 0).map((b) => ({ ticker: b.ticker, usd: b.c / 100 }));
    if (list.length === 1) return []; // the one member left wants less than the smallest trade
    list = small.length === buys.length ? [list.reduce((a, b) => (b.want > a.want ? b : a))] : list.filter((w) => !small.some((s) => s.ticker === w.ticker));
  }
  return [];
}

/**
 * One rebalance of a Nest wallet, as NestRebalancer allows it: sell some of the single most-over stock that `room` lets
 * Nest sell (dollars its sell limit has left this week) and buy the stocks under target. `values` are dollars at
 * Chainlink prices, which is what the contract checks. Sells 90% of the excess, at most what the limit has left and
 * 90% of what the under-target stocks want, so the trade's costs can't carry a stock across its target. Only when the
 * mix drifts more than `trigger` basis points; null when no sale of at least `minTrade` dollars fits.
 */
export function planSale({ values, targets, room, gates = {}, minTrade = 0.05, trigger = 500 }) {
  const members = Object.keys(targets);
  const total = members.reduce((s, t) => s + (values[t] ?? 0), 0);
  if (!(total > 0) || driftBps(values, targets) <= trigger) return null;
  const gap = (t) => (values[t] ?? 0) - total * targets[t];
  const wants = members.filter((t) => gap(t) <= -minTrade && (gates[t]?.buy ?? true)).map((t) => ({ ticker: t, usd: -gap(t) }));
  const over = members.filter((t) => (room[t] ?? 0) > 0 && gap(t) > 0 && (gates[t]?.sell ?? true)).sort((a, b) => gap(b) - gap(a))[0];
  if (!over || !wants.length) return null;
  const usd = Math.min(0.9 * gap(over), room[over], 0.9 * wants.reduce((s, w) => s + w.usd, 0));
  return usd >= minTrade ? { ticker: over, usd, wants } : null;
}
