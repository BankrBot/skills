#!/usr/bin/env node
// Checks an unsigned SATSWAP swap before anyone signs it. No dependencies, no network, no keys.
// Usage: node verify.mjs request.json response.json
//   request.json   what the user agreed to: {"sell","buy","amount","taker","minBuyAmount"?,"slippageBps"?,"partner"?,"partnerFeeBps"?}
//   response.json  the full answer from POST https://satswap.globalbtc.workers.dev/v1/prepare
// It rebuilds the whole transaction from the request and refuses on any difference, even one byte.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ROUTER = '0x2626664c2603336e57b271c5c0b26f421741e481'; // Uniswap SwapRouter02 on Base
export const FEE_WALLET = '0xe103509c233c7304d4f67cf92fa1c37754a7368c';
const FEE_BPS = 5n, MAX_PARTNER_BPS = 50, WETH = '0x4200000000000000000000000000000000000006';
export const TOKENS = {
  ETH: ['0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', 18], USDC: ['0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', 6],
  WETH: [WETH, 18], cbBTC: ['0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf', 8],
  cbETH: ['0x2ae3f1ec7f1f5012cfeab0185bfc7aa3cf0dec22', 18], EURC: ['0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42', 6],
  DAI: ['0x50c5725949a6f0c72e6c4a641f24049a917db0cb', 18], AERO: ['0x940181a94a35a4569e4529a3cdfb74e38fd98631', 18],
  VIRTUAL: ['0x0b3e328455c4059eeb9e3f84b5543f74e24e7e1b', 18], DEGEN: ['0x4ed4e862860bed51a9570b96d89af5e1b0efefed', 18],
  BRETT: ['0x532f27101965dd16442e59d40670faf5ebb142e4', 18], TOSHI: ['0xac1bd2486aaf3b5c0fc3fd868558b082a531b2b4', 18],
  MORPHO: ['0xbaa5cc21fd487b8fcc2f632f3f4e8d37262a0842', 18],
};
const word = (x) => (typeof x === 'string' ? x.replace(/^0x/, '').toLowerCase() : x.toString(16)).padStart(64, '0');
const bytes = (h) => word(BigInt(h.length / 2)) + h.padEnd(Math.ceil(h.length / 64) * 64, '0');
const isAddress = (a) => typeof a === 'string' && /^0x[0-9a-f]{40}$/i.test(a) && !/^0x0{40}$/.test(a);
const lower = (x) => String(x ?? '').toLowerCase();
function units(text, decimals) {
  const m = /^(\d{1,30})(?:\.(\d{1,18}))?$/.exec(String(text ?? '').trim());
  if (!m || (m[2] ?? '').length > decimals) return null;
  return BigInt(m[1] + (m[2] ?? '').padEnd(decimals, '0'));
}

/** Returns a list of problems. An empty list means the transaction is exactly the swap in the request. */
export function verify(request, response, now = Math.floor(Date.now() / 1000)) {
  const bad = [], tx = response?.transaction;
  const sell = TOKENS[request?.sell], buy = TOKENS[request?.buy];
  if (!sell || !buy) return ['The request must name two supported tokens exactly, for example USDC and ETH'];
  if (!isAddress(request.taker)) return ['The request needs the wallet that will sign'];
  const amount = units(request.amount, sell[1]);
  if (!amount) return ['The request amount is not a valid positive number'];
  if (!tx) return ['The response has no transaction'];
  const taker = lower(request.taker), sellEth = request.sell === 'ETH', buyEth = request.buy === 'ETH';
  const sellPool = sellEth ? WETH : sell[0], buyPool = buyEth ? WETH : buy[0];

  // What the answer says it is
  if (response.chainId !== 8453 || tx.chainId !== 8453) bad.push('Wrong chain: must be Base (8453)');
  if (lower(response.sellToken) !== sell[0] || lower(response.buyToken) !== buy[0]) bad.push('Tokens differ from the request');
  if (response.sellAmount !== String(amount)) bad.push('Sell amount differs from the request');
  if (lower(tx.from) !== taker) bad.push('Transaction is for a different wallet');
  if (lower(tx.to) !== ROUTER) bad.push('Target is not Uniswap SwapRouter02 on Base');
  let value = -1n;
  try { value = BigInt(tx.value); } catch { /* reported below */ }
  if (value !== (sellEth ? amount : 0n)) bad.push('ETH value is wrong');

  // Smallest amount the user can receive
  let min = 0n, quoted = 0n;
  try { min = BigInt(response.minBuyAmount); quoted = BigInt(response.buyAmount); } catch { /* reported below */ }
  const slippage = request.slippageBps ?? 50;
  if (!Number.isInteger(slippage) || slippage < 1 || slippage > 300) return [...bad, 'slippageBps must be 1 to 300'];
  if (min <= 0n || quoted <= 0n || min < (quoted * BigInt(10000 - slippage)) / 10000n) bad.push('Minimum received is lower than the slippage limit allows');
  if (request.minBuyAmount != null) {
    const floor = units(request.minBuyAmount, buy[1]);
    if (floor === null || min < floor) bad.push('Minimum received is below what the user accepted');
  }

  // Fees: 0.05%, plus a partner fee only if the request asked for one
  const fees = [[FEE_WALLET, (amount * FEE_BPS) / 10000n]];
  const partnerBps = request.partnerFeeBps ?? 0;
  if (!Number.isInteger(partnerBps) || partnerBps < 0 || partnerBps > MAX_PARTNER_BPS) return [...bad, 'partnerFeeBps must be 0 to 50'];
  if (partnerBps > 0) {
    if (!isAddress(request.partner)) return [...bad, 'A partner fee needs a partner wallet'];
    fees.push([lower(request.partner), (amount * BigInt(partnerBps)) / 10000n]);
  }
  const main = fees.reduce((left, [, fee]) => left - fee, amount);

  // Route: one or two Uniswap V3 pools, through WETH or USDC only
  const path = lower(response.path), hop = '(?:000064|0001f4|000bb8|002710)';
  const middle = `(?:${hop}(?:${WETH.slice(2)}|${TOKENS.USDC[0].slice(2)}))?`;
  if (!new RegExp(`^${sellPool.slice(2)}${middle}${hop}${buyPool.slice(2)}$`).test(path)) return [...bad, 'Route is not an allowed Uniswap V3 path'];

  // Rebuild the calls and compare the whole transaction
  const swap = (to, input, least) => 'b858183f' + word(32n) + word(128n) + word(to) + word(input) + word(least) + bytes(path);
  const feeOnSell = request.sell === 'USDC' || (request.buy !== 'USDC' && sellPool === WETH);
  const calls = [];
  for (const [to, fee] of fees) {
    if (feeOnSell) calls.push(sellEth ? '1c58db4f' + word(fee) : 'f2d5d56b' + word(sellPool) + word(fee), 'df2ab5bb' + word(sellPool) + word(fee) + word(to));
    else calls.push(swap(to, fee, (min * fee) / main));
  }
  if (buyEth) calls.push(swap('0x2', main, min), '49404b7c' + word(min) + word(taker));
  else calls.push(swap(taker, main, min));
  let head = '', body = '', offset = calls.length * 32;
  for (const call of calls) { const b = bytes(call); head += word(BigInt(offset)); body += b; offset += b.length / 2; }
  const data = lower(tx.data), deadline = /^0x5ae401dc[0-9a-f]{64}/.test(data) ? BigInt('0x' + data.slice(10, 74)) : 0n;
  if (deadline <= BigInt(now)) bad.push('Expired: ask for a new quote');
  else if (deadline > BigInt(now) + 900n) bad.push('Deadline is too far away');
  if (data !== '0x5ae401dc' + word(deadline) + word(64n) + word(BigInt(calls.length)) + head + body) bad.push('Transaction contents do not match the request');

  // Approval: exact amount, router only
  const a = response.approval;
  if (sellEth) { if (a) bad.push('Selling ETH needs no approval'); }
  else if (lower(a?.spender) !== ROUTER || lower(a?.transaction?.to) !== sell[0] || lower(a?.transaction?.from) !== taker || a?.transaction?.value !== '0x0' ||
    lower(a?.transaction?.data) !== '0x095ea7b3' + word(ROUTER) + word(amount)) bad.push('Approval is not the exact amount to the router');
  return bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [request, response] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, 'utf8')));
    const problems = verify(request, response);
    console.log(problems.length ? 'STOP. Do not sign.\n- ' + problems.join('\n- ') : 'OK. The transaction matches the request. The wallet owner must still approve it.');
    process.exitCode = problems.length ? 1 : 0;
  } catch (e) { console.log('STOP. Could not check: ' + e.message); process.exitCode = 1; }
}
