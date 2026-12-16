// nest skill: a Nest account's live rule, read straight from Base. A Nest wallet's rule is the spend permission it
// signed for Nest's router: its extraData holds the picked stocks, the share kept and each pick's weight, and its
// allowance is the weekly limit. Coinbase's permission manager logs each use (indexed by account and spender) and each
// approval and revocation (with the whole permission), so no Nest server is needed. A rule shows here once Nest has
// made a buy under it; after the user changes their rule, from the first buy under the new one.
import { NEST_ROUTER, NEST_ROUTER_FROM_BLOCK, STOCKS, USDC } from "./markets.mjs";
import { addrWord, big, blockNumber, rpc, strip0x, uintWord, wordAt } from "./chain.mjs";

const SPM = "0xf85210B21cC50302F477BA56686d2019dC9b67Ad";
const APPROVED = "0x40a18f36db551498d122b5bfe203819b4c710502e7401e2bd6d2ccc6d2ceb558"; // SpendPermissionApproved(bytes32,(…))
const REVOKED = "0xff59e520513907d7deffc74c82b5492b06b2988d7d03dacfd4995de47fe94c95"; // SpendPermissionRevoked(bytes32,(…))
const USED = "0xbcba65b462dfff1a0af642e2ccd28778c64fcb16da2132dabf6eee8906d6753c"; // SpendPermissionUsed(bytes32,address,address,address,(…))
const STEP = 50_000n;
const addr = (w) => "0x" + w.slice(24).toLowerCase();
const range = (from, to) => ({ fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16) });

/** The newest log matching `topics`, walking back from `to` a chunk at a time, no further than `floor`. */
async function newest(topics, to, floor) {
  for (let hi = to; hi >= floor; hi -= STEP) {
    const lo = hi - STEP + 1n > floor ? hi - STEP + 1n : floor;
    const found = await rpc("eth_getLogs", [{ address: SPM, topics, ...range(lo, hi) }]);
    if (found.length) return found[found.length - 1];
  }
  return null;
}

/** Whether a log matching `topics` exists from `from` to `to`, walking forward. */
async function any(topics, from, to) {
  for (let lo = from; lo <= to; lo += STEP) {
    const hi = lo + STEP - 1n < to ? lo + STEP - 1n : to;
    if ((await rpc("eth_getLogs", [{ address: SPM, topics, ...range(lo, hi) }])).length) return true;
  }
  return false;
}

/** The permission in an approval log: one dynamic tuple, so a head offset, nine fields, then extraData. */
function permissionOf(data) {
  const d = strip0x(data), t = Number(big(wordAt(d, 0))) / 32, f = (i) => wordAt(d, t + i);
  const extraAt = t + Number(big(f(8))) / 32, extraLen = Number(big(wordAt(d, extraAt)));
  return {
    account: addr(f(0)), spender: addr(f(1)), token: addr(f(2)), allowance: big(f(3)), period: Number(big(f(4))), start: Number(big(f(5))),
    end: Number(big(f(6))), salt: big(f(7)), extraData: d.slice((extraAt + 1) * 64, (extraAt + 1) * 64 + extraLen * 2),
  };
}

/** Nest's rule layout: (address[] stocks, uint16 keepBps, uint8[] weights, bool settled). */
function ruleOf(extra) {
  const list = (at) => { const n = Number(big(wordAt(extra, at))); return Array.from({ length: n }, (_, i) => wordAt(extra, at + 1 + i)); };
  const tokens = list(Number(big(wordAt(extra, 0))) / 32).map(addr);
  const weights = list(Number(big(wordAt(extra, 2))) / 32).map((w) => Number(big(w)));
  return { tokens, keepBps: Number(big(wordAt(extra, 1))), weights, settled: big(wordAt(extra, 3)) === 1n };
}

/**
 * The live rule of the Nest wallet at `address`: the permission behind its latest buy through Nest's router, if it is
 * not revoked and not past its end. A few requests: back from the tip to the latest buy, back to that permission's
 * approval, then forward for a revocation. Throws with a sentence for the user when there is none.
 */
export async function nestRule(address, nowSeconds) {
  const who = address.toLowerCase(), head = await blockNumber(), floor = BigInt(NEST_ROUTER_FROM_BLOCK);
  const used = await newest([USED, null, "0x" + addrWord(who), "0x" + addrWord(NEST_ROUTER)], head, floor);
  if (!used) throw new Error("This wallet has no Nest rule on Base yet. Its rule shows here once Nest has made its first buy under it.");
  const hash = used.topics[1], at = BigInt(used.blockNumber);
  const approval = await newest([APPROVED, hash], at, floor);
  if (!approval) throw new Error("Could not find this Nest rule's approval on Base. Try again in a minute.");
  const p = permissionOf(approval.data);
  if (p.account !== who || p.spender !== NEST_ROUTER.toLowerCase() || p.token !== USDC.toLowerCase()) throw new Error("That is not a Nest rule.");
  if (p.end <= nowSeconds || (await any([REVOKED, hash], BigInt(approval.blockNumber), head)))
    throw new Error("This Nest's rule changed or was turned off since its last buy. Connect again after Nest's next buy for it.");
  const r = ruleOf(p.extraData);
  const picks = r.tokens.map((t) => STOCKS.find((s) => s.token.toLowerCase() === t)?.ticker);
  if (picks.some((t) => !t)) throw new Error("This Nest rule picks a stock this skill does not trade yet.");
  return {
    nest: who, picks, weights: Object.fromEntries(picks.map((t, i) => [t, r.weights[i]])),
    investPct: 100 - r.keepBps / 100, keepPct: r.keepBps / 100, weeklyUsd: Number(p.allowance) / 1e6, waitsForSettle: r.settled,
    permission: { ...p, extraData: "0x" + p.extraData }, // the whole signed permission, for an agent's seat
  };
}

/** A Nest account's mix in the shape plan and portfolio take (like an index, with weights). */
export const nestIndex = (rule) => ({ id: "nest", name: "Nest mix", members: rule.picks, weights: rule.weights, nest: rule.nest });

/**
 * Calldata for NestAgents.invest(SpendPermission, Leg[], bytes32), encoded by hand: the permission is a tuple with one
 * dynamic field (extraData), the legs a static array. `memo` is a 64-hex-digit word.
 */
export function seatInvestData(p, legs, memo) {
  const extra = strip0x(p.extraData);
  const perm = [addrWord(p.account), addrWord(p.spender), addrWord(p.token), uintWord(p.allowance), uintWord(p.period), uintWord(p.start), uintWord(p.end), uintWord(p.salt), uintWord(9 * 32),
    uintWord(extra.length / 2), extra.padEnd(Math.ceil(extra.length / 64) * 64, "0")].join("");
  const legWords = uintWord(legs.length) + legs.map((l) => addrWord(l.pool) + uintWord(l.usdcIn) + uintWord(l.minOut)).join("");
  return "0x66aa890e" + uintWord(3 * 32) + uintWord(3 * 32 + perm.length / 2) + strip0x(memo) + perm + legWords;
}
