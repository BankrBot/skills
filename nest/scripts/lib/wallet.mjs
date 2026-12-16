// nest skill: live market and wallet reads shared by the scripts.
import { USDC, STOCKS, INDEXES } from "./markets.mjs";
import { balanceOf, ethBalance, poolPrice, reference } from "./chain.mjs";
import { gate } from "./engine.mjs";

export const usd = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const stockOf = (t) => STOCKS.find((s) => s.ticker === t.toUpperCase());
export const short = (name) => name.replace(/,? (Inc\.?|Corporation|PBC|Corp\.?|Platforms|Technologies|Holdings)$/i, "").replace(/ Inc\.?$/i, "");
/**
 * A Nest account's own mix, as its app shows it: "NVDA:5,ANT:5" (ticker:weight, weights 1 to 10). Same shape as an
 * index, with weights. Only stocks this skill can trade.
 */
export function mixOf(text) {
  const parts = String(text ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => x.split(":"));
  const members = parts.map(([t]) => String(t).toUpperCase()), weights = Object.fromEntries(parts.map(([t, w]) => [String(t).toUpperCase(), Number(w ?? 5)]));
  if (!members.length || new Set(members).size !== members.length) throw new Error("Give the mix as TICKER:weight pairs, each stock once, e.g. NVDA:5,ANT:5.");
  const bad = members.filter((t) => !STOCKS.some((s) => s.ticker === t));
  if (bad.length) throw new Error(`Not a stock this skill trades: ${bad.join(", ")}. Stocks: ${STOCKS.map((s) => s.ticker).join(", ")}.`);
  if (members.some((t) => !(Number.isInteger(weights[t]) && weights[t] >= 1 && weights[t] <= 10))) throw new Error("Each weight is a whole number from 1 to 10.");
  return { id: "mix", name: "Nest mix", members, weights };
}

export function indexOf(id) {
  const i = INDEXES.find((x) => x.id === String(id ?? "").toLowerCase());
  if (!i) throw new Error(`No index "${id}". Indexes: ${INDEXES.map((x) => x.id).join(", ")}.`);
  return i;
}

/** Each stock's pool price, Chainlink reference and whether it may be bought or sold now, at chain time `now`. */
export async function market(tickers, now) {
  const rows = await Promise.all(tickers.map(async (t) => {
    const s = stockOf(t);
    const [price, ref] = await Promise.all([poolPrice(s), reference(s, now)]);
    return [t, { stock: s, price, ref, gate: gate(price, ref) }];
  }));
  return Object.fromEntries(rows);
}

/** What a wallet holds: USDC, ETH for gas, and each stock's units (8 decimals) and value at the pool price. */
export async function holdings(address, m) {
  const tickers = Object.keys(m);
  const [usdc, eth, ...bals] = await Promise.all([balanceOf(USDC, address), ethBalance(address), ...tickers.map((t) => balanceOf(m[t].stock.token, address))]);
  const units = Object.fromEntries(tickers.map((t, i) => [t, bals[i]]));
  const values = Object.fromEntries(tickers.map((t) => [t, (Number(units[t]) / 1e8) * m[t].price]));
  return { usdc, eth, units, values };
}
