#!/usr/bin/env node
// capybara selftest. Offline: the transaction checks against a real borrow Capybara returned for a
// real Nvidia holder on Base, and tampered copies of it, each of which must be refused.
// With --live: read-only calls to Capybara (no keys, no writes, no cost).
// Exit 0 = all pass; a failure exits 1 and names the check.
import { BASE_URL, dollarsToUsdc, verify } from "./capybara.mjs";

const HOLDER = "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC";
const SPOKE = "0x17905Db0e4A3514467539956c084180616AE7B8D";
const NVDA = "0xb20000000000000000000078ee7ce2fE4908108C";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const me = HOLDER.slice(2).toLowerCase().padStart(64, "0");
const spoke = SPOKE.slice(2).toLowerCase().padStart(64, "0");
const u = (n) => BigInt(n).toString(16).padStart(64, "0");
const tx = (to, data, description) => ({ to, data, value: "0", chainId: 8453, description });

// $250 against 3.51 NVDA, as /api/agent/borrow returned it on 3 Dec 2026.
const borrow = () => [
  tx(NVDA, "0x095ea7b3" + spoke + u(351_000_000), "Let Aave take 3.51 NVDA"),
  tx(SPOKE, "0x852a56a5" + u(5) + u(351_000_000) + me, "Lock 3.51 NVDA on Aave"),
  tx(SPOKE, "0x9e35c533" + u(5) + u(1) + me, "Use the NVDA as collateral"),
  tx(SPOKE, "0xd6bda0c0" + u(7) + u(250_000_000) + me, "Borrow $250.00 USDC"),
];
const repayAll = () => [
  tx(USDC, "0x095ea7b3" + spoke + u(250_090_000), "Let Aave take the USDC"),
  tx(SPOKE, "0xb1e8f8ef" + u(7) + "f".repeat(64) + me, "Pay back the whole loan"),
  tx(SPOKE, "0x0ad58d2f" + u(5) + "f".repeat(64) + me, "Unlock 3.51 NVDA back to the wallet"),
];
const B = { wallet: HOLDER, kind: "borrow", borrowUsdc: 250_000_000n };
const R = { wallet: HOLDER, kind: "repay", repayUsdc: "all" };
const edit = (txs, i, f) => txs.map((t, j) => (j === i ? f({ ...t }) : t));
const swapWord = (data, k, word) => data.slice(0, 10 + 64 * k) + word + data.slice(10 + 64 * (k + 1));
const attacker = "1".repeat(64).replace(/^.{24}/, "0".repeat(24));

const results = [];
const check = (name, ok) => results.push({ name, ok: !!ok });
const passes = (txs, ctx) => verify({ transactions: txs }, ctx).length === 0;
const refused = (txs, ctx) => verify({ transactions: txs }, ctx).length > 0;

check("dollars parse to USDC units", dollarsToUsdc("$1,250.50") === 1_250_500_000n && dollarsToUsdc("abc") === null);
check("a real borrow passes", passes(borrow(), B));
check("a real full repay passes", passes(repayAll(), R));
check("borrowing more than asked is refused", refused(edit(borrow(), 3, (t) => ({ ...t, data: swapWord(t.data, 1, u(999_000_000)) })), B));
check("borrowing for another wallet is refused", refused(edit(borrow(), 3, (t) => ({ ...t, data: swapWord(t.data, 2, attacker) })), B));
check("approving anyone but the spoke is refused", refused(edit(borrow(), 0, (t) => ({ ...t, data: swapWord(t.data, 0, attacker) })), B));
check("approving more shares than are locked is refused", refused(edit(borrow(), 0, (t) => ({ ...t, data: swapWord(t.data, 1, u(10n ** 12n)) })), B));
check("a call to another contract is refused", refused(edit(borrow(), 1, (t) => ({ ...t, to: "0x" + "2".repeat(40) })), B));
check("sending ETH is refused", refused(edit(borrow(), 3, (t) => ({ ...t, value: "1" })), B));
check("another chain is refused", refused(edit(borrow(), 3, (t) => ({ ...t, chainId: 1 })), B));
check("a doubled 0x prefix is refused", refused(edit(borrow(), 3, (t) => ({ ...t, data: "0x" + t.data })), B));
check("borrowing USDC as if it were a stock is refused", refused(edit(borrow(), 1, (t) => ({ ...t, data: swapWord(t.data, 0, u(7)) })), B));
check("turning collateral off is refused", refused(edit(borrow(), 2, (t) => ({ ...t, data: swapWord(t.data, 1, u(0)) })), B));
check("a withdraw inside a borrow is refused", refused([...borrow(), repayAll()[2]], B));
check("a part payment that takes shares back is refused", refused(repayAll(), { ...R, repayUsdc: 100_000_000n }));
check("repaying a different amount is refused", refused(edit(repayAll(), 1, (t) => ({ ...t, data: swapWord(t.data, 1, u(1)) })), R));

if (process.argv.includes("--live")) {
  const run = async (path, body) => {
    const r = await fetch(BASE_URL + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const pos = await run(`/api/agent/position/${HOLDER}`);
  check(`live: position answers (${BASE_URL})`, pos.status === 200 && pos.body.ok && pos.body.say);
  const b = await run("/api/agent/borrow", { wallet: HOLDER, stock: "NVDA", dollars: "250" });
  check("live: a $250 borrow comes back and passes the checks", b.status === 200 && passes(b.body.transactions, B));
  const g = await run("/api/agent/borrow", { wallet: HOLDER, stock: "NVDA", dollars: "999999" });
  check("live: a greedy borrow is refused with the most on offer", g.status === 409 && /The most is/.test(g.body.say));
}

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"}  ${r.name}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} failed` : `\nall ${results.length} passed`);
process.exit(failed ? 1 : 0);
