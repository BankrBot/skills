#!/usr/bin/env node
// Checks the transactions CantorFi prepared against what the user agreed to, before the wallet signs anything.
// It decodes the calldata itself and ignores every description in the answer. No network, no key, no dependency.
//
//   node check-plan.mjs --action supply   --token USDC --amount 100  --wallet 0x… < answer.json
//   node check-plan.mjs --action swap     --token USDC --amount 100  --receive ETH --min 0.03 --wallet 0x… < answer.json
//   node check-plan.mjs --action stake    --token USDC --amount 100  --days 30 --wallet 0x… < answer.json
//   node check-plan.mjs --action register --name "My app" --wallet 0x… < answer.json
//   node check-plan.mjs --action create_market --app-id 0x… --market 0x…,0x… --wallet 0x… < answer.json
//
// A vault opened by an application is not pinned here: give --vault, --token-address and --decimals once
// isClientVault(vault) has answered true on the client vault factory (see SKILL.md).
// A token outside USDC, WETH and ETH in a swap: give its address and decimals as SYMBOL:0x…:decimals.
//
// Exit 0 and a JSON summary: show it to the user, then send exactly these transactions. Exit 1: send nothing.

import { readFileSync } from "node:fs";

const PROTOCOL = "0x07a49526f2bac012d80e4659d1c4640fac49e7c5";
const CLIENT_VAULTS = "0xde874d767de374437ad48bc135391362e0aba188";
const TOKENS = { USDC: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6], WETH: ["0x4200000000000000000000000000000000000006", 18], ETH: ["0x" + "0".repeat(40), 18] };
const VAULTS = {
  USDC: { vault: "0x2ff1208bb2b17fcd402e110b08217d61a4313c1a", receipt: "0x668a63fc5755bd99a86450c419e3957373de7208", staking: "0xc25e2a9ae1e9e072c98097d40c50e65d570fc7c9" },
  WETH: { vault: "0x4bf47894c74b19a2d96e7d82c01f3df4c13a0275", receipt: "0x988eabec7c952b9b669b984dfb5bff89f8734ca6", staking: "0x18423061d45dda026b0273ed70d8c015ea27c15e" },
};
// Attribution bytes CantorFi adds after the arguments; the contracts ignore them.
const SUFFIX = "62635f77666933737877330b0080218021802180218021802180218021";
const FN = { approve: "095ea7b3", supply: "3265ec49", borrow: "c5ebeaec", repay: "0e752702", withdraw: "2e1a7d4d", claimInterest: "35981fd8", stake: "7b0472f0", unstake: "2def6620", claimRewards: "372500ab", swap: "073a6f35", register: "7b30d908", createMarket: "6ca35809" };

const stop = (why) => { console.error(`STOP: ${why}. Send nothing.`); process.exit(1); };
const flags = {};
for (let i = 2; i < process.argv.length; i += 2) {
  if (!process.argv[i].startsWith("--") || process.argv[i + 1] === undefined) stop(`unreadable option ${process.argv[i]}`);
  flags[process.argv[i].slice(2)] = process.argv[i + 1];
}
const need = (name) => flags[name] ?? stop(`--${name} is missing`);
const address = (value, name) => (/^0x[0-9a-fA-F]{40}$/.test(value) ? value.toLowerCase() : stop(`${name} is not an address`));
const units = (text, decimals) => {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m || (m[2] ?? "").length > decimals) stop(`${text} is not an amount with at most ${decimals} decimals`);
  return BigInt(m[1] + (m[2] ?? "").padEnd(decimals, "0"));
};
const word = (value) => BigInt(value).toString(16).padStart(64, "0");
const token = (text) => {
  const [symbol, at, decimals] = text.split(":");
  if (at) return { symbol, address: address(at, symbol), decimals: Number(decimals ?? stop(`${symbol} needs its decimals`)) };
  const known = TOKENS[symbol] ?? stop(`${symbol} is not pinned: give it as SYMBOL:0x…:decimals`);
  return { symbol, address: known[0], decimals: known[1] };
};

let answer;
try { answer = JSON.parse(readFileSync(0, "utf8")); } catch { stop("the answer is not JSON (CantorFi refused, read its message)"); }
const action = need("action"), wallet = address(need("wallet"), "wallet"), list = answer.transactions;
if (answer.chainId !== 8453) stop(`chain ${answer.chainId} is not Base`);
if (!Array.isArray(list) || !list.length) stop("no transaction in the answer");
if (answer.warning) stop(`CantorFi says: ${answer.warning}`);

const steps = list.map((tx, i) => {
  const data = String(tx.data ?? "").toLowerCase().replace(/^0x/, "");
  if (!/^([0-9a-f]{2}){4,}$/.test(data)) stop(`step ${i + 1} has unreadable calldata`);
  if (tx.chainId !== undefined && Number(tx.chainId) !== 8453) stop(`step ${i + 1} is not on Base`);
  if (tx.from !== undefined && address(tx.from, "from") !== wallet) stop(`step ${i + 1} is for another wallet`);
  const body = data.endsWith(SUFFIX) ? data.slice(0, -SUFFIX.length) : data;
  return { to: address(String(tx.to), "to"), value: BigInt(tx.value ?? 0), fn: body.slice(0, 8), args: body.slice(8) };
});
const same = (step, wanted, name) => {
  if (!step) stop(`the step "${name}" is missing`);
  if (step.to !== wanted.to) stop(`"${name}" goes to ${step.to}, not ${wanted.to}`);
  if (step.value !== (wanted.value ?? 0n)) stop(`"${name}" sends ${step.value} wei, not ${wanted.value ?? 0n}`);
  if (step.fn !== wanted.fn) stop(`"${name}" calls 0x${step.fn}, not 0x${wanted.fn}`);
  if (wanted.args !== undefined && step.args !== wanted.args) stop(`"${name}" does not carry the amounts and addresses agreed`);
};
// Every step is expected and none is added: an approval names the agreed spender and the agreed amount, nothing more.
const plan = (...wanted) => {
  if (steps.length !== wanted.length) stop(`${steps.length} transactions instead of ${wanted.length}`);
  wanted.forEach(([name, step], i) => same(steps[i], step, name));
};
const allow = (at, spender, amount) => ["approve", { to: at, fn: FN.approve, args: word(spender) + word(amount) }];
const summary = { action, wallet, chain: "Base" };

if (["supply", "repay", "borrow", "withdraw", "claim_interest", "stake", "unstake", "claim_rewards"].includes(action)) {
  let asset, places;
  if (flags.vault) {
    asset = { symbol: need("token"), address: address(need("token-address"), "token"), decimals: Number(need("decimals")) };
    places = { vault: address(flags.vault, "vault"), receipt: flags.receipt && address(flags.receipt, "receipt"), staking: flags.staking && address(flags.staking, "staking") };
    if (asset.symbol === "ETH") asset.address = TOKENS.WETH[0];
  } else {
    asset = token(need("token"));
    places = VAULTS[asset.symbol === "ETH" ? "WETH" : asset.symbol] ?? stop(`${asset.symbol} has no pinned vault: give --vault, --token-address and --decimals`);
  }
  const inEth = asset.symbol === "ETH", amount = ["supply", "repay", "borrow", "withdraw"].includes(action) ? units(need("amount"), asset.decimals) : 0n;
  Object.assign(summary, { vault: places.vault, token: asset.symbol, amount: flags.amount });
  if (action === "supply") {
    // supply(amount, (isLocked, lockDuration, canWithdrawEarly, earlyWithdrawalFee)): never locked.
    const deposit = { to: places.vault, fn: FN.supply, args: word(amount) + word(0) + word(0) + word(1) + word(0) };
    inEth ? plan(["supply", { ...deposit, value: amount }]) : plan(allow(asset.address, places.vault, amount), ["supply", deposit]);
  } else if (action === "repay") {
    const pay = { to: places.vault, fn: FN.repay, args: word(amount) };
    inEth ? plan(["repay", { ...pay, value: amount }]) : plan(allow(asset.address, places.vault, amount), ["repay", pay]);
  } else if (action === "borrow" || action === "withdraw") plan([action, { to: places.vault, fn: FN[action], args: word(amount) }]);
  else if (action === "claim_interest") plan(["claim interest", { to: places.vault, fn: FN.claimInterest, args: "" }]);
  else {
    if (!places.staking || !places.receipt) stop("give --receipt and --staking for this vault");
    if (action === "stake") {
      const receipts = units(need("amount"), 18), seconds = BigInt(need("days")) * 86400n;
      plan(allow(places.receipt, places.staking, receipts), ["stake", { to: places.staking, fn: FN.stake, args: word(receipts) + word(seconds) }]);
      summary.lockedDays = Number(flags.days);
    } else plan([action, { to: places.staking, fn: action === "unstake" ? FN.unstake : FN.claimRewards, args: "" }]);
  }
} else if (action === "swap") {
  const sold = token(need("token")), bought = token(need("receive")), amount = units(need("amount"), sold.decimals), least = units(need("min"), bought.decimals);
  const swap = steps.at(-1), args = swap.args, at = (i) => args.slice(64 * i, 64 * i + 64), isEth = sold.symbol === "ETH";
  const wanted = { to: PROTOCOL, fn: FN.swap, value: isEth ? amount : 0n };
  isEth ? plan(["swap", wanted]) : plan(allow(sold.address, PROTOCOL, amount), ["swap", wanted]);
  // (adapter, tokenIn, tokenOut, amountIn, minAmountOut, recipient, deadline, …): the router pays `recipient` at least
  // `minAmountOut` or reverts, and refuses an adapter CantorFi did not allow.
  if (at(1) !== word(sold.address) || at(2) !== word(bought.address)) stop("the swap is not between the tokens agreed");
  if (at(3) !== word(amount)) stop("the swap does not sell the amount agreed");
  if (at(5) !== word(wallet)) stop("the swap does not pay the user's wallet");
  const minimum = BigInt(`0x${at(4)}`), left = Number(BigInt(`0x${at(6)}`)) - Math.floor(Date.now() / 1000);
  if (minimum < least) stop("the least received is below what the user accepted");
  if (left < 30 || left > 3600) stop("the quote has expired, or never expires: ask again");
  Object.assign(summary, { sells: `${flags.amount} ${sold.symbol}`, receivesAtLeast: `${Number(minimum) / 10 ** bought.decimals} ${bought.symbol}`, secondsLeft: left });
} else if (action === "register") {
  plan(["register", { to: PROTOCOL, fn: FN.register }]);
  const name = Buffer.from(need("name"), "utf8"), args = steps[0].args, offset = Number(BigInt(`0x${args.slice(0, 64)}`)) * 2;
  if (args.slice(offset, offset + 64) !== word(name.length) || !args.slice(offset + 64).startsWith(name.toString("hex"))) stop("the application does not carry the name agreed");
  const receiver = flags["fee-recipient"] ? address(flags["fee-recipient"], "fee recipient") : wallet;
  if (args.slice(192, 256) !== word(receiver)) stop("the application's fees go to another address");
  Object.assign(summary, { name: flags.name, feesPaidTo: receiver, moves: "no money" });
} else if (action === "create_market") {
  plan(["create market", { to: CLIENT_VAULTS, fn: FN.createMarket }]);
  const args = steps[0].args, members = need("market").split(",").map((item) => address(item, "market token"));
  if (args.slice(0, 64) !== need("app-id").toLowerCase().replace(/^0x/, "")) stop("the market is for another application");
  const start = Number(BigInt(`0x${args.slice(64, 128)}`)) * 2;
  if (args.slice(start, start + 64) !== word(members.length)) stop("the market does not have the vaults agreed");
  members.forEach((member, i) => { if (args.slice(start + 64 + 896 * i, start + 128 + 896 * i) !== word(member)) stop(`vault ${i + 1} is not for the token agreed`); });
  Object.assign(summary, { application: flags["app-id"], vaults: members, loansEndAfterDays: Number(BigInt(`0x${args.slice(128, 192)}`)) / 86400 || null, moves: "no money" });
} else stop(`${action} is not covered by this skill`);

console.log(JSON.stringify({ ok: true, ...summary, transactions: steps.length }, null, 2));
