#!/usr/bin/env node
// Offline test of check-trade.mjs: real KyberSwap calldata (fixtures.json, never signed or sent) must
// pass, and every tampered copy must be refused for the right reason. Exit 0 = all pass.

import { readFileSync } from "node:fs";
import { checkTrade, BUILDER_SUFFIX, ROUTER } from "./check-trade.mjs";

const { buy, sell } = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"));
const NOW = Date.parse(buy.answer.validUntil) - 100_000;
const EVIL = "2222222222222222222222222222222222222222";
const want = (f, over = {}) => ({ wallet: f.wallet, symbol: f.symbol, side: f.side, maxIn: f.maxIn, minOut: f.minOut, maxUsd: 500, dayUsd: 500, spentUsd: 0, ...over });
const word = (n) => BigInt(n).toString(16).padStart(64, "0");

/** A copy of the answer with one transaction changed; dataLength follows the data unless set. */
function edit(f, step, change) {
  const answer = structuredClone(f.answer);
  const t = answer.transactions.find((x) => x.step === step);
  Object.assign(t, change(t));
  if (!("dataLength" in change(t))) t.dataLength = t.data.length;
  return answer;
}
/** Replaces the i-th word of the swap description (0 srcToken ... 6 dstReceiver, 7 amount, 8 minimum). */
function descWord(f, i, value) {
  return edit(f, "swap", (t) => {
    const args = t.data.slice(10);
    const at = (byte) => Number(BigInt("0x" + args.slice(byte * 2, byte * 2 + 64)));
    const desc = at(0) + at(at(0) + 96);
    const p = (desc + i * 32) * 2;
    return { data: t.data.slice(0, 10) + args.slice(0, p) + value + args.slice(p + 64) };
  });
}
/** Points a list or the permit (word i of the description) at new content added after the arguments. */
function descTail(f, i, content) {
  const t = f.answer.transactions.find((x) => x.step === "swap");
  const args = t.data.slice(10, -BUILDER_SUFFIX.length);
  const at = (byte) => Number(BigInt("0x" + args.slice(byte * 2, byte * 2 + 64)));
  const desc = at(0) + at(at(0) + 96);
  const moved = descWord(f, i, word(args.length / 2 - desc));
  const s = moved.transactions.find((x) => x.step === "swap");
  s.data = s.data.slice(0, -BUILDER_SUFFIX.length) + content + BUILDER_SUFFIX;
  s.dataLength = s.data.length;
  return moved;
}
/** The same swap written for the router's other function, swapSimpleMode. */
function simpleMode(f) {
  return edit(f, "swap", (t) => {
    const args = t.data.slice(10, -BUILDER_SUFFIX.length);
    const at = (byte) => Number(BigInt("0x" + args.slice(byte * 2, byte * 2 + 64)));
    const desc = args.slice((at(0) + at(at(0) + 96)) * 2);
    const empty = 128 + desc.length / 2;
    return { data: "0x8af033fb" + word(1) + word(128) + word(empty) + word(empty) + desc + word(0) + BUILDER_SUFFIX };
  });
}
const without = (f, step) => ({ ...f.answer, transactions: f.answer.transactions.filter((t) => t.step !== step) });

const cases = [
  // name, answer, what the user confirmed, time, the problem expected (null = must pass)
  ["real buy", buy.answer, want(buy), NOW, null],
  ["real sell", sell.answer, want(sell), NOW, null],
  ["buy with no approval needed", without(buy, "approve"), want(buy), NOW, null],
  ["buy sized down keeps the rate", buy.answer, want(buy, { maxIn: String(Number(buy.maxIn) * 2), minOut: String(Number(buy.minOut) * 2) }), NOW, null],
  ["swapSimpleMode", simpleMode(buy), want(buy), NOW, null],
  ["other recipient", descWord(buy, 6, EVIL.padStart(64, "0")), want(buy), NOW, "pays a different wallet"],
  ["other recipient, swapSimpleMode", simpleMode({ ...buy, answer: descWord(buy, 6, EVIL.padStart(64, "0")) }), want(buy), NOW, "pays a different wallet"],
  ["other input token", descWord(buy, 0, EVIL.padStart(64, "0")), want(buy), NOW, "spends a different token"],
  ["other output token", descWord(buy, 1, EVIL.padStart(64, "0")), want(buy), NOW, "buys a different token"],
  ["other stock asked for", buy.answer, want(buy, { symbol: "NVDAc" }), NOW, "buys a different token"],
  ["other side asked for", buy.answer, want(buy, { side: "sell", minOut: "1" }), NOW, "spends a different token"],
  ["amount doubled", descWord(buy, 7, word(BigInt(Number(buy.maxIn) * 2e6))), want(buy), NOW, "spends more than the user confirmed"],
  ["minimum zero", descWord(buy, 8, word(0)), want(buy), NOW, "accepts less than the user confirmed"],
  ["minimum lowered", descWord(buy, 8, word(1000)), want(buy), NOW, "accepts less than the user confirmed"],
  ["fee added", descTail(descTailFixture(buy, 4, word(1) + EVIL.padStart(64, "0")), 5, word(1) + word(20)), want(buy), NOW, "pays a fee"],
  ["permit added", descTail(buy, 10, word(32) + word(1)), want(buy), NOW, "carries a permit"],
  ["split amounts too big", descTail(descTailFixture(buy, 2, word(1) + EVIL.padStart(64, "0")), 3, word(1) + word(10n ** 12n)), want(buy), NOW, "split amounts"],
  ["swap to another contract", edit(buy, "swap", () => ({ to: "0x" + EVIL })), want(buy), NOW, "does not go to the KyberSwap router"],
  ["swap sends ETH", edit(buy, "swap", () => ({ value: "1" })), want(buy), NOW, "sends ETH"],
  ["other chain", edit(buy, "swap", () => ({ chainId: 1 })), want(buy), NOW, "not on Base"],
  ["other function", edit(buy, "swap", (t) => ({ data: "0xa9059cbb" + t.data.slice(10) })), want(buy), NOW, "does not decode"],
  ["data one character short", edit(buy, "swap", (t) => ({ data: t.data.slice(0, -1) })), want(buy), NOW, "not whole hex bytes"],
  ["data cut but tidy", edit(buy, "swap", (t) => ({ data: t.data.slice(0, 400) + BUILDER_SUFFIX })), want(buy), NOW, "does not decode"],
  ["dataLength wrong", edit(buy, "swap", (t) => ({ dataLength: t.data.length + 2 })), want(buy), NOW, "dataLength"],
  ["no Builder Code", edit(buy, "swap", (t) => ({ data: t.data.slice(0, -2) + "00" })), want(buy), NOW, "Builder Code"],
  ["approval for another spender", edit(buy, "approve", (t) => ({ data: t.data.replace(ROUTER.slice(2), EVIL) })), want(buy), NOW, "approval is not for exactly"],
  ["unlimited approval", edit(buy, "approve", (t) => ({ data: t.data.slice(0, 74) + "f".repeat(64) + BUILDER_SUFFIX })), want(buy), NOW, "approval is not for exactly"],
  ["approval of another token", edit(buy, "approve", () => ({ to: "0x" + EVIL })), want(buy), NOW, "approval is for a different token"],
  ["approval alone", without(buy, "swap"), want(buy), NOW, "must hold one swap"],
  ["an extra transaction", { ...buy.answer, transactions: [...buy.answer.transactions, buy.answer.transactions[1]] }, want(buy), NOW, "must hold one swap"],
  ["over the limit for one trade", buy.answer, want(buy, { maxUsd: 99 }), NOW, "limit for one trade"],
  ["over the limit for 24 hours", buy.answer, want(buy, { spentUsd: 450 }), NOW, "limit for 24 hours"],
  ["sell over the limit", sell.answer, want(sell, { maxUsd: 1 }), NOW, "limit for one trade"],
  ["too many decimals", buy.answer, want(buy, { maxIn: "100.0000001" }), NOW, "at most 6 decimals"],
  ["no limit given", buy.answer, want(buy, { maxUsd: NaN }), NOW, "maxUsd must be a number"],
  ["expired", buy.answer, want(buy), NOW + 200_000, "too little time"],
  ["no expiry", { ...buy.answer, validUntil: undefined }, want(buy), NOW, "too little time"],
  ["unknown symbol", buy.answer, want(buy, { symbol: "constructor" }), NOW, "pinned token list"],
  ["empty answer", {}, want(buy), NOW, "must hold one swap"],
];
function descTailFixture(f, i, content) {
  return { ...f, answer: descTail(f, i, content) };
}

let failed = 0;
for (const [name, answer, confirmed, now, expected] of cases) {
  const r = checkTrade(answer, confirmed, now);
  const good = expected === null ? r.ok && r.submit?.length > 0 : !r.ok && r.submit === null && r.problems.some((p) => p.includes(expected));
  if (!good) failed++;
  console.log(`${good ? "ok  " : "FAIL"} ${name}${good ? "" : `: ${JSON.stringify(r.problems)}`}`);
}
console.log(failed ? `${failed} of ${cases.length} failed` : `all ${cases.length} passed`);
process.exitCode = failed ? 1 : 0;
