#!/usr/bin/env node
// Talks to Capybara for the Bankr agent. Plain node 18+, no dependencies.
//
//   node scripts/capybara.mjs position <wallet>
//   node scripts/capybara.mjs borrow   <wallet> <TICKER> <dollars>
//   node scripts/capybara.mjs repay    <wallet> <dollars|all>
//
// Prints one JSON object: `say` is the line for the user, `transactions` are unsigned
// {to, data, value, chainId, description} in the order they must be sent. Exit 0 means Capybara's
// checks and its mainnet dry run passed AND every transaction passed the checks below. Anything
// else means stop and relay `say`.
//
// The script does not take the server's word for the transactions. Before it prints them it checks
// each one against Aave V4's MAG7 spoke on Base and the Coinbase stock tokens, the only contracts a
// Capybara loan ever touches: right contract, right function, this wallet as the account, no ETH
// sent, and for a borrow exactly the amount asked for. A transaction that fails any check is not
// printed at all.

import { pathToFileURL } from "node:url";

export const BASE_URL = (process.env.CAPYBARA_URL || "https://capybara-peach.vercel.app").replace(/\/$/, "");
export const CHAIN_ID = 8453;

// Aave V4 MAG7 spoke on Base and the reserves on it (reserve id: token). Checked on chain 3 Dec 2026.
export const SPOKE = "0x17905db0e4a3514467539956c084180616ae7b8d";
export const USDC = { reserveId: 7, token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" };
export const STOCKS = {
  0: { symbol: "AAPL", token: "0xb200000000000000000000c2e324d24d7eecd1fb" },
  1: { symbol: "AMZN", token: "0xb200000000000000000000d9192b6b456483c2e8" },
  2: { symbol: "GOOGL", token: "0xb2000000000000000000002d0ba3164cc74f58b7" },
  3: { symbol: "META", token: "0xb2000000000000000000008bc8786b856e61707c" },
  4: { symbol: "MSFT", token: "0xb200000000000000000000ab99cfa739e253872b" },
  5: { symbol: "NVDA", token: "0xb20000000000000000000078ee7ce2fe4908108c" },
  6: { symbol: "TSLA", token: "0xb2000000000000000000001e800a7f5189430cd0" },
  8: { symbol: "SPCX", token: "0xb2000000000000000000007b9fcbd005511acbd5" },
};

const SEL = {
  approve: "0x095ea7b3", // approve(address spender, uint256 amount)
  supply: "0x852a56a5", // supply(uint256 reserveId, uint256 amount, address onBehalfOf)
  setUsingAsCollateral: "0x9e35c533", // (uint256 reserveId, bool usingAsCollateral, address onBehalfOf)
  borrow: "0xd6bda0c0", // borrow(uint256 reserveId, uint256 amount, address onBehalfOf)
  repay: "0xb1e8f8ef", // repay(uint256 reserveId, uint256 amount, address onBehalfOf)
  withdraw: "0x0ad58d2f", // withdraw(uint256 reserveId, uint256 amount, address onBehalfOf)
};

const usage = "usage: capybara.mjs position <wallet> | borrow <wallet> <TICKER> <dollars> | repay <wallet> <dollars|all>";

/** "250", "$1,250.50" -> USDC base units (6 decimals) as a bigint, or null. */
export function dollarsToUsdc(text) {
  const m = String(text).trim().replace(/[$,]/g, "").match(/^(\d{1,9})(?:\.(\d{1,6}))?$/);
  if (!m) return null;
  return BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0"));
}

const words = (data) => {
  const body = data.slice(10);
  const out = [];
  for (let i = 0; i < body.length; i += 64) out.push(body.slice(i, i + 64));
  return out;
};
const MAX = 2n ** 256n - 1n;
const asUint = (w) => BigInt("0x" + w);
const asAddr = (w) => "0x" + w.slice(24);

/** Every reason a transaction is not one a Capybara loan sends. Empty means it passed. */
export function problems(tx, { wallet, kind, borrowUsdc, repayUsdc }) {
  const p = [];
  const me = wallet.toLowerCase();
  const to = String(tx.to ?? "").toLowerCase();
  const data = String(tx.data ?? "").toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(to)) p.push("`to` is not an address");
  if (!/^0x[0-9a-f]{8}([0-9a-f]{64})*$/.test(data)) p.push("`data` is not a single 0x-prefixed ABI call");
  if (String(tx.value ?? "0") !== "0") p.push("sends ETH");
  if (Number(tx.chainId) !== CHAIN_ID) p.push("not Base");
  if (p.length) return p;

  const sel = data.slice(0, 10);
  const w = words(data);
  const stockTokens = Object.values(STOCKS).map((s) => s.token);
  const stockIds = Object.keys(STOCKS).map(BigInt);

  if (sel === SEL.approve) {
    if (w.length !== 2) return ["approve with the wrong arguments"];
    if (asAddr(w[0]) !== SPOKE) p.push("approves someone other than Aave's spoke");
    const token = kind === "repay" ? USDC.token : null;
    if (token ? to !== token : !stockTokens.includes(to)) p.push(`approves a token a ${kind} does not use`);
    return p;
  }

  if (to !== SPOKE) return ["calls a contract other than Aave's spoke"];
  if (w.length !== 3) return ["spoke call with the wrong arguments"];
  if (asAddr(w[2]) !== me) p.push("acts for a different wallet");
  const reserve = asUint(w[0]);
  const allowed =
    kind === "borrow"
      ? { [SEL.supply]: "stock", [SEL.setUsingAsCollateral]: "stock", [SEL.borrow]: "usdc" }
      : { [SEL.repay]: "usdc", [SEL.withdraw]: "stock" };
  const wants = allowed[sel];
  if (!wants) return [...p, `a ${kind} does not call this function`];
  if (wants === "usdc" && reserve !== BigInt(USDC.reserveId)) p.push("touches a reserve other than USDC");
  if (wants === "stock" && !stockIds.includes(reserve)) p.push("touches a reserve that is not a stock");
  if (sel === SEL.setUsingAsCollateral && asUint(w[1]) !== 1n) p.push("turns collateral off");
  if (sel === SEL.borrow && asUint(w[1]) !== borrowUsdc) p.push("borrows a different amount from the one asked for");
  if (sel === SEL.repay && asUint(w[1]) !== (repayUsdc === "all" ? MAX : repayUsdc)) p.push("repays a different amount from the one asked for");
  return p;
}

/** Checks the whole run: each transaction, and their order. */
export function verify(body, ctx) {
  const txs = body.transactions;
  if (!Array.isArray(txs) || txs.length === 0) return ["no transactions"];
  const out = [];
  txs.forEach((tx, i) => problems(tx, ctx).forEach((p) => out.push(`step ${i + 1} (${tx.description || "?"}): ${p}`)));
  if (ctx.kind === "borrow") {
    const last = String(txs.at(-1).data).slice(0, 10).toLowerCase();
    if (last !== SEL.borrow) out.push("the run does not end with the borrow");
    if (txs.filter((t) => String(t.data).slice(0, 10).toLowerCase() === SEL.borrow).length !== 1) out.push("more than one borrow");
    // The stock approved must be the stock supplied.
    const approve = txs.find((t) => String(t.data).slice(0, 10).toLowerCase() === SEL.approve);
    const supply = txs.find((t) => String(t.data).slice(0, 10).toLowerCase() === SEL.supply);
    if (Boolean(approve) !== Boolean(supply)) out.push("an approval without a supply, or the other way round");
    if (approve && supply) {
      const id = Number(asUint(words(String(supply.data).toLowerCase())[0]));
      if (STOCKS[id]?.token !== String(approve.to).toLowerCase()) out.push("approves one stock and supplies another");
      const approved = asUint(words(String(approve.data).toLowerCase())[1]);
      const supplied = asUint(words(String(supply.data).toLowerCase())[1]);
      if (approved !== supplied) out.push("approves a different number of shares from the number locked");
    }
  }
  if (ctx.kind === "repay") {
    const first = String(txs[0].data).slice(0, 10).toLowerCase();
    const second = String(txs[1]?.data ?? "").slice(0, 10).toLowerCase();
    if (first !== SEL.approve || second !== SEL.repay) out.push("the run does not start with approve, then repay");
    if (txs.filter((t) => String(t.data).slice(0, 10).toLowerCase() === SEL.withdraw).length && ctx.repayUsdc !== "all") out.push("takes shares back on a part payment");
  }
  return out;
}

async function call(path, json) {
  const res = json
    ? await fetch(`${BASE_URL}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(json) })
    : await fetch(`${BASE_URL}${path}`);
  const body = await res.json().catch(() => ({ ok: false, say: `Capybara answered ${res.status} with no JSON.` }));
  if (res.status === 451) body.say = "Capybara turned this request away by region. It is not offered in the US.";
  if (!body.say && body.error) body.say = body.error;
  return { res, body };
}

async function main(argv) {
  const [cmd, wallet, a, b] = argv;
  if (!cmd || !/^0x[0-9a-fA-F]{40}$/.test(wallet ?? "")) return [{ ok: false, say: usage }, 2];

  let kind;
  let borrowUsdc = 0n;
  let repayUsdc = 0n;
  let r;
  try {
    if (cmd === "position") {
      r = await call(`/api/agent/position/${wallet}`);
    } else if (cmd === "borrow" && a && b) {
      borrowUsdc = dollarsToUsdc(b);
      if (!borrowUsdc) return [{ ok: false, say: `"${b}" is not an amount of dollars.` }, 2];
      kind = "borrow";
      r = await call("/api/agent/borrow", { wallet, stock: a, dollars: b.replace(/[$,]/g, "") });
    } else if (cmd === "repay" && a) {
      repayUsdc = a === "all" ? "all" : dollarsToUsdc(a);
      if (!repayUsdc) return [{ ok: false, say: `"${a}" is not an amount of dollars.` }, 2];
      kind = "repay";
      r = await call("/api/agent/repay", { wallet, dollars: a === "all" ? "all" : a.replace(/[$,]/g, "") });
    } else {
      return [{ ok: false, say: usage }, 2];
    }
  } catch (e) {
    return [{ ok: false, say: `Could not reach Capybara at ${BASE_URL}: ${e.message}` }, 1];
  }

  const { res, body } = r;
  if (!res.ok || !body.ok) return [body, 1];
  if (kind) {
    const bad = verify(body, { wallet, kind, borrowUsdc, repayUsdc });
    if (bad.length) {
      return [{ ok: false, say: "Capybara sent transactions that failed this skill's own checks, so none were kept. Nothing was sent.", problems: bad }, 1];
    }
  }
  return [body, 0];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [out, code] = await main(process.argv.slice(2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(code);
}
