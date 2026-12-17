#!/usr/bin/env node
// base-stocks skill helper. Node >= 18, zero dependencies.
// Reads prices and baskets from the base-stocks API, quotes trades against BasketZap on Base,
// and emits UNSIGNED transactions ({to, data, value, chainId}) for Bankr's arbitrary-transaction tool.
// It never signs, never holds keys, and never sends anything itself.
//
//   node base-stocks.mjs price <SYMBOL|token>
//   node base-stocks.mjs basket [basketAddress]
//   node base-stocks.mjs quote <buy|sell> <units> [--basket 0x..]
//   node base-stocks.mjs plan <buy|sell> <units> --wallet 0x.. [--slippage 1] [--basket 0x..]
//   node base-stocks.mjs holdings --wallet 0x.. [--basket 0x..]
//
// Output: one JSON object on stdout. `ok: false` comes with a non-zero exit code and a `detail` to relay.

const API = (process.env.BASE_STOCKS_API || "https://base-stocks-api.vercel.app").replace(/\/$/, "");
const RPC = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const CHAIN_ID = 8453;
const BMAG7 = "0xaBf06F7e25E1cAbDB9D25FB80aAcD6D3d25eD0BF";
const ZAP = "0xE0Ac3EAc27f9AB89f28c14b6B0a7329B7Dc398a1";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const MIN_GAS_ETH = 30_000_000_000_000n; // 0.00003 ETH covers approve + a 7-swap zap at Base fees with room to spare

const SEL = {
  mintWithUsdc: "bcdf5cb9",
  redeemToUsdc: "b5c14040",
  quoteMint: "8b8ebc74",
  quoteRedeem: "cf1802af",
  approve: "095ea7b3",
  allowance: "dd62ed3e",
  balanceOf: "70a08231",
};

// ---------- output ----------
function done(obj) {
  process.stdout.write(JSON.stringify({ ok: true, ...obj }, null, 2) + "\n");
  process.exit(0);
}
function fail(detail, extra = {}) {
  process.stdout.write(JSON.stringify({ ok: false, detail, ...extra }, null, 2) + "\n");
  process.exit(1);
}

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : dflt;
};
const positional = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--")));
const isAddr = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);

// ---------- abi ----------
const word = (hex) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const uint = (n) => word(BigInt(n).toString(16));
const addr = (a) => word(a);
const addrArray = (list) => uint(list.length) + list.map(addr).join("");
const callData = (sel, ...words) => "0x" + sel + words.join("");

function parseUnits(s, decimals) {
  if (!/^\d+(\.\d+)?$/.test(String(s))) fail(`"${s}" is not a positive number.`);
  const [i, f = ""] = String(s).split(".");
  if (f.length > decimals) fail(`Use at most ${decimals} decimal places.`);
  return BigInt(i) * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals));
}
function formatUnits(n, decimals, shown = decimals) {
  const neg = n < 0n;
  const v = neg ? -n : n;
  const base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, "0").slice(0, shown).replace(/0+$/, "");
  return (neg ? "-" : "") + (v / base).toString() + (frac ? "." + frac : "");
}
const usd = (raw6) => "$" + Number(formatUnits(raw6, 6)).toFixed(2);

// ---------- io ----------
async function api(path) {
  let res;
  try {
    res = await fetch(API + path);
  } catch (e) {
    fail(`The base-stocks API is unreachable (${e.message}). Try again shortly.`);
  }
  if (res.status === 404) fail(`Not found: ${path}`);
  if (!res.ok) fail(`The base-stocks API returned ${res.status} for ${path}.`);
  return res.json();
}
async function rpc(method, params) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const j = await res.json();
      if (j.error) return { error: j.error };
      return { result: j.result };
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  fail(`Base RPC unreachable (${lastErr?.message}). Set BASE_RPC_URL to another endpoint and retry.`);
}
async function call(to, data, from) {
  const r = await rpc("eth_call", [{ to, data, ...(from ? { from } : {}) }, "latest"]);
  if (r.error) return { error: r.error };
  return { result: r.result };
}
const firstWord = (hex) => BigInt("0x" + hex.slice(2, 66));
async function erc20(token, sel, ...words) {
  const r = await call(token, callData(sel, ...words));
  if (r.error) fail(`Could not read ${token} on Base: ${r.error.message}`);
  return firstWord(r.result);
}

// ---------- basket ----------
async function loadBasket(address) {
  const b = await api(`/v1/baskets/${address}`);
  const pools = b.components.map((c) => c.pool);
  return { ...b, pools, buyable: pools.every(isAddr) };
}
async function quote(side, b, units) {
  const sel = side === "buy" ? SEL.quoteMint : SEL.quoteRedeem;
  const data = callData(sel, addr(b.address), uint(units), uint(0x60), addrArray(b.pools));
  const r = await call(ZAP, data);
  if (r.error) fail(`The zap could not quote this trade: ${r.error.message}. Liquidity may be too thin for this size.`);
  return firstWord(r.result);
}

// ---------- commands ----------
const [cmd, a1, a2] = positional;
const basketAddr = flag("basket", BMAG7);
if (!isAddr(basketAddr)) fail("--basket must be a 0x address.");

if (cmd === "price") {
  if (!a1) fail("Usage: price <SYMBOL|token address>, e.g. price NVDA");
  const id = isAddr(a1) ? a1 : a1.toUpperCase().replace(/C$/, "") + "c";
  const p = await api(`/v1/stocks/${id}/price`);
  const src =
    p.source === "feed"
      ? "Chainlink NAV feed"
      : p.source === "pool"
        ? "Aerodrome pool, 30-minute average"
        : String(p.source);
  done({
    symbol: p.symbol,
    token: p.token,
    priceUsd: p.price,
    source: p.source,
    market: p.market,
    nav: p.nav,
    report: `${p.symbol}: $${Number(p.price).toFixed(2)} (${src}).`,
  });
}

if (cmd === "basket") {
  const b = await loadBasket(a1 && isAddr(a1) ? a1 : basketAddr);
  done({
    address: b.address,
    symbol: b.symbol,
    name: b.name,
    navPerUnitUsd: b.navPerUnit,
    navFresh: b.navFresh,
    marketPerUnitUsd: b.market?.perUnitUsd,
    buyableWithUsdc: b.buyable,
    components: b.components.map((c) => ({
      symbol: c.symbol,
      tokensPerUnit: formatUnits(BigInt(c.unitAmount), 8),
      marketPriceUsd: c.marketPrice,
    })),
    report:
      `${b.symbol} (${b.name}) is worth $${Number(b.navPerUnit).toFixed(2)} per unit` +
      `${b.navFresh ? "" : " at the last market close"}. Holds ` +
      b.components.map((c) => c.symbol.replace(/c$/, "")).join(", ") +
      `.${b.buyable ? " Buyable with USDC." : " Not every stock has a pool, so it can't be bought with USDC."}`,
  });
}

if (cmd === "quote" || cmd === "plan") {
  const side = a1;
  if (side !== "buy" && side !== "sell") fail(`Usage: ${cmd} <buy|sell> <units>`);
  const units = parseUnits(a2 ?? "", 18);
  if (units === 0n) fail("Units must be greater than zero.");
  const b = await loadBasket(basketAddr);
  if (!b.buyable) fail(`${b.symbol} has a stock without an Aerodrome pool, so it can't be traded with USDC.`);
  const q = await quote(side, b, units);
  const slipBps = BigInt(Math.round(Number(flag("slippage", "1")) * 100));
  if (slipBps < 0n || slipBps > 500n) fail("Slippage must be between 0 and 5 percent.");
  const bound = side === "buy" ? (q * (10000n + slipBps)) / 10000n : (q * (10000n - slipBps)) / 10000n;
  const navUsd = Number(formatUnits(units, 18)) * Number(b.navPerUnit);
  const premium = navUsd ? ((Number(formatUnits(q, 6)) - navUsd) / navUsd) * 100 : 0;
  const unitsStr = formatUnits(units, 18);
  const vsNav = `${premium >= 0 ? "+" : ""}${premium.toFixed(2)}% vs its value`;

  if (cmd === "quote") {
    done({
      side,
      units: unitsStr,
      usdc: formatUnits(q, 6),
      boundUsdc: formatUnits(bound, 6),
      navUsd: Number(navUsd.toFixed(6)),
      report:
        side === "buy"
          ? `${unitsStr} ${b.symbol} costs ${usd(q)} USDC (${vsNav}); at most ${usd(bound)} with ${Number(slipBps) / 100}% slippage.`
          : `Selling ${unitsStr} ${b.symbol} returns ${usd(q)} USDC (${vsNav}); at least ${usd(bound)} with ${Number(slipBps) / 100}% slippage.`,
    });
  }

  // plan
  const wallet = flag("wallet");
  if (!isAddr(wallet)) fail("plan needs --wallet <the user's Bankr EVM address>.");
  const gas = await rpc("eth_getBalance", [wallet, "latest"]);
  if (gas.error) fail(`Could not read the wallet's ETH balance: ${gas.error.message}`);
  const eth = BigInt(gas.result);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 20 * 60);
  const txs = [];
  let confirm;

  if (side === "buy") {
    const bal = await erc20(USDC, SEL.balanceOf, addr(wallet));
    if (bal < bound)
      fail(`The wallet has ${usd(bal)} USDC but this purchase needs up to ${usd(bound)}.`, {
        gate: "usdc-balance",
        value: formatUnits(bal, 6),
        limit: formatUnits(bound, 6),
      });
    const allowance = await erc20(USDC, SEL.allowance, addr(wallet), addr(ZAP));
    if (allowance < bound)
      txs.push({
        label: `Allow BasketZap to spend up to ${usd(bound)} USDC`,
        to: USDC,
        data: callData(SEL.approve, addr(ZAP), uint(bound)),
        value: "0",
        chainId: CHAIN_ID,
      });
    txs.push({
      label: `Buy ${unitsStr} ${b.symbol} for at most ${usd(bound)} USDC`,
      to: ZAP,
      data: callData(
        SEL.mintWithUsdc,
        addr(b.address),
        uint(units),
        uint(bound),
        addr(wallet),
        uint(0xc0),
        uint(deadline),
        addrArray(b.pools),
      ),
      value: "0",
      chainId: CHAIN_ID,
    });
    confirm = `Buy ${unitsStr} ${b.symbol} for about ${usd(q)} USDC (at most ${usd(bound)})? yes/no`;
  } else {
    const held = await erc20(b.address, SEL.balanceOf, addr(wallet));
    if (held < units)
      fail(`The wallet holds ${formatUnits(held, 18)} ${b.symbol}, less than ${unitsStr}.`, {
        gate: "basket-balance",
        value: formatUnits(held, 18),
        limit: unitsStr,
      });
    const allowance = await erc20(b.address, SEL.allowance, addr(wallet), addr(ZAP));
    if (allowance < units)
      txs.push({
        label: `Allow BasketZap to take ${unitsStr} ${b.symbol}`,
        to: b.address,
        data: callData(SEL.approve, addr(ZAP), uint(units)),
        value: "0",
        chainId: CHAIN_ID,
      });
    txs.push({
      label: `Sell ${unitsStr} ${b.symbol} for at least ${usd(bound)} USDC`,
      to: ZAP,
      data: callData(
        SEL.redeemToUsdc,
        addr(b.address),
        uint(units),
        uint(bound),
        addr(wallet),
        uint(0xc0),
        uint(deadline),
        addrArray(b.pools),
      ),
      value: "0",
      chainId: CHAIN_ID,
    });
    confirm = `Sell ${unitsStr} ${b.symbol} for about ${usd(q)} USDC (at least ${usd(bound)})? yes/no`;
  }

  if (eth < MIN_GAS_ETH)
    fail(`The wallet has ${formatUnits(eth, 18, 6)} ETH on Base; it needs about 0.00003 ETH for gas.`, {
      gate: "gas",
      value: formatUnits(eth, 18),
      limit: formatUnits(MIN_GAS_ETH, 18),
    });

  done({
    side,
    units: unitsStr,
    quoteUsdc: formatUnits(q, 6),
    boundUsdc: formatUnits(bound, 6),
    deadline: Number(deadline),
    confirm,
    txs,
    report: `${txs.length} transaction${txs.length > 1 ? "s" : ""} ready. Submit in order; the plan expires in 20 minutes.`,
  });
}

if (cmd === "holdings") {
  const wallet = flag("wallet");
  if (!isAddr(wallet)) fail("holdings needs --wallet <address>.");
  const b = await loadBasket(basketAddr);
  const held = await erc20(b.address, SEL.balanceOf, addr(wallet));
  const value = Number(formatUnits(held, 18)) * Number(b.navPerUnit);
  done({
    symbol: b.symbol,
    units: formatUnits(held, 18),
    valueUsd: Number(value.toFixed(2)),
    report:
      held === 0n
        ? `No ${b.symbol} in this wallet.`
        : `${formatUnits(held, 18, 6)} ${b.symbol}, worth $${value.toFixed(2)}.`,
  });
}

fail("Unknown command. Use: price, basket, quote, plan, holdings.");
