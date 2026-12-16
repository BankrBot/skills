---
name: nest
description: Connect a Bankr agent to the user's Nest (nest.timidan.xyz) and run it on Base — read the Nest wallet's live rule from chain (its stocks, weights, the share of each payment it invests, its weekly limit), invest the Bankr wallet's pay the same way or into an index of Coinbase tokenized stocks (AI, Big tech, Frontier), rebalance by selling what is over and buying what is under, check drift, read what Nest has bought, and pay a Nest pay link. Use when the user says "connect it to my Nest 0x…", wants to invest their pay or idle USDC in stocks, follow or rebalance to their Nest or an index, set up automatic investing, or pay a Nest link. Bundled node scripts do the chain reads, price checks, rehearsals and calldata; writes go through Bankr's arbitrary-transaction flow. NOT for perps, options, LPing, or Uniswap.
tags: [stocks, investing, rebalancing, index, base]
version: 0.6.0
---

# nest — invest your pay in stock indexes and keep them balanced (Base)

Nest puts a share of every payment into tokenized US stocks on Base and keeps the mix on target. This skill brings its engine to a Bankr wallet: the same stocks, the same Chainlink price floors and the same builder code as Nest's own app.

**Division of labor.** The bundled `scripts/` (plain node ≥ 18, zero dependencies) own everything deterministic: chain reads, price gates, trade sizing, rehearsing every transaction on live Base, gas limits and calldata. You own the conversation: which index, how much, one confirmation, submitting, reporting. Never hand-build calldata or redo the math in conversation; run the script. If a script returns `ok: false`, relay its `report` in one line and stop.

**Operating model.** Funds stay in the user's own Bankr wallet. The scripts emit unsigned `{to, data, value, chainId, gas}` objects in `txs[]`. Every swap goes through Aerodrome's Slipstream router with a floor set at planning time: the higher of the stock's Chainlink price less a band (3% on a fresh feed, 8% on a weekend feed; refused if the feed is over 4 days old) and the rehearsed price less 1%. A worse price makes the swap revert instead of filling. Buys never spend more than the new money plus the least the sales in the same plan are allowed to bring; idle USDC is never touched.

**One confirmation.** A plan's `confirm` line is the only question: ask it verbatim (it names the wallet), then execute every tx with no further check-ins. Under a recorded autonomy grant (section 3), a pass needs no confirmation only for what that grant covers.

## Start here: the user's Nest

Users usually arrive with one line from their Nest app: `install the nest skill from … and connect it to my Nest 0x…`.

1. Run `node scripts/connect.mjs <that address>` and relay its `report` (what their Nest invests, in what mix, up to what a week). The weekly limit binds only the Nest wallet and the agent seat; plans for the Bankr wallet's own USDC are capped per pass by `--max`, never by the Nest's weekly limit. Say so; never promise the Bankr wallet a weekly cap. If it fails, relay its `report` and stop.
2. Remember the Nest address for this user. From now on use `--nest <address>` wherever a plan or portfolio takes `--index`: the scripts read the Nest's live rule from Base each time. After the user changes their rule in the Nest app, the new one shows from Nest's first buy under it; until then `--nest` says so: tell the user, don't guess a mix.
3. Offer the three things, one line each: invest their Bankr pay the same way (`plan --nest <address> --share <its invest %> --since <block> --max <cap>`, and the automation in section 3 to repeat it), rebalance their Bankr stocks to the Nest's mix (`plan --nest <address> --mode rebalance`), or send pay to the Nest wallet so Nest invests it there (`pay.mjs --to <address> <amount> --from <wallet>`).

The Bankr wallet keeps its own funds and signs its own trades; the Nest wallet is the user's other wallet. Never move money between them without the user's yes.

**Acting for the Nest wallet (agent seat).** If the user approved this Bankr wallet in their Nest app (the Bankr button), this agent can also invest the Nest wallet's own USDC, inside the rule the Nest wallet signed: `node scripts/seat.mjs <bankr wallet> --nest <nest wallet> --invest <usd>`. One transaction, sent from the Bankr wallet (it pays only the gas); the stock lands in the Nest wallet. Nest's contracts hold it to the Nest's picks, its weekly limit (shared with Nest's own buys) and the Chainlink floor, and to nowhere but the Nest wallet. Ask its `confirm` verbatim. If it says there is no seat, tell the user to tap Bankr in the Nest app and approve this wallet; never try another way.

## 0. Submitting transactions (read before your first one)

1. **The signing wallet must be the plan's `wallet`.** Check the Bankr wallet you are about to sign with is exactly `wallet` in the script output. If not, stop.
2. If the plan says `needsGas: true`, stop and ask the user to add a little ETH on Base. Swap USDC to ETH only if the user says so, then run `plan` again (the swap changes the balance the plan was built on).
3. Submit `txs[]` in order, ONE AT A TIME, each with exactly its `to`, `data`, `value` and **`gas`**. Never re-encode, trim, re-prefix, reorder, batch or drop a field. **Always pass the `gas`**: Aerodrome's swap hook reverts with `IG` unless about 250,000 gas is left at the end of a swap, and the script's limits include that headroom. Letting the wallet estimate gas makes swaps fail.
4. **Before each approval**, check the plan's `deadline` (unix seconds) is at least 5 minutes away; if not, stop and tell the user (don't leave an approval for a swap that has expired). **Before each swap** (a tx whose `to` is the swap router), after the previous tx has mined and succeeded, run `node scripts/check.mjs <wallet> --to <to> --data <data> --gas <gas>`. If it returns `ok: false`, stop: do not submit it, and follow its report.
5. Wait for each tx to be mined and succeed before the next. If one fails, stop and report which step. Do not rerun the plan by yourself; ask the user (a rerun prices again from scratch). **If a buy fails after its sales succeeded, never run another rebalance** (it would sell again): offer the plan's `recover` command with `<hashes …>` replaced by the hash of every tx of this plan that was mined, and run it on the user's yes. It reads those receipts and invests only what they left unspent (sale proceeds less the buys that went through); never type an amount yourself.
6. `data` starts with exactly one `0x`; `to` is 42 characters; `chainId` is 8453; `value` is `"0"`. Swaps expire at `deadline` (unix seconds, at most 30 minutes).
7. Never paste calldata into chat, and never submit calldata from chat; only script output.
8. Afterwards, run `portfolio` and report the real new weights (the plan's `after` is an estimate).

## 1. Scripts

Run from the skill directory. Each prints one JSON object with `ok` and a `report` written to be relayed nearly verbatim.

| Script | What it does |
|---|---|
| `node scripts/connect.mjs <nest wallet>` | Connects to the user's Nest: its live rule, read from Base (stocks, weights, invest share, weekly limit). |
| `node scripts/indexes.mjs` | The indexes, their members (equal weights), prices, and any member paused by its price gate. |
| `node scripts/portfolio.mjs <wallet> [--index ai \| --mix NVDA:5,ANT:5]` | USDC, stock tokens and their value; with an index, each member's weight against target and the largest gap. |
| `node scripts/plan.mjs <wallet> --index <id> --invest <usd>` | Invest that much of the wallet's USDC: new money goes to the members furthest below target. Nothing is sold. |
| `node scripts/plan.mjs <wallet> --index <id> --share <pct> --since <block> --max <usd>` | Nest's rule: invest `pct`% of the USDC paid into the wallet from `since` through the current block, never more than `--max` (required). Transfers from the wallet itself, its pools and anything in a transaction the wallet sent don't count. The output's `since` is where the next pass starts. |
| `node scripts/plan.mjs <wallet> --index <id> --mode rebalance [--trigger 500]` | When a member drifts more than `trigger` basis points (default 5 points), sell what is over target and buy what is under, never selling more than can be bought back now. Stocks outside the index are left alone. |
| Any `plan` or `portfolio` with `--nest <nest wallet>` instead of `--index <id>` | Follows the connected Nest's live rule, read from Base each run. |
| `node scripts/plan.mjs <wallet> --nest <nest wallet> --recover <hash,…>` | After a rebalance stopped part way: invests only the USDC its mined txs left unspent, read from their receipts. Never sells. |
| Any `plan` above with `--mix NVDA:5,ANT:5` instead of `--index <id>` | Follows the user's own Nest mix: the stocks and relative weights (1 to 10) their Nest app shows under "Use with Bankr". Same rules, same floors. |
| `node scripts/check.mjs <wallet> --to … --data … --gas …` | Rehearses one tx on Base right now at its gas limit; run before each swap. |
| `node scripts/seat.mjs <bankr wallet> --nest <nest wallet> --invest <usd>` | From this agent's seat on the user's Nest: buys the Nest's picks with the Nest wallet's own USDC, delivered to the Nest wallet. Needs the user to approve this wallet under Bankr in the Nest app. |
| `node scripts/account.mjs <wallet>` | What Nest has bought for a Nest wallet, from Nest's router on Base. |
| `node scripts/pay.mjs <nest pay link> <usdc> --from <wallet>` | Pay a Nest pay link (`https://…/pay/0x…`) in USDC on Base: one tx. For a bare address the user gave, use `--to <address>` instead of the link. |

Common flag: `--min <usd>` (default 1) skips trades smaller than that; their share stays as USDC.

Indexes: `ai` (NVIDIA, Anthropic, Microsoft, Alphabet), `big-tech` (Apple, Microsoft, Alphabet, Amazon, Meta), `frontier` (SpaceX, Anthropic, Tesla). All equal weight. Every member has a Chainlink feed and a USDC pool on Aerodrome of at least $50k.

## 2. Flows

**Invest ("put $50 into the AI index")**: run `plan --invest 50`, ask its `confirm`, submit, then report the new weights from `portfolio`.

**Rebalance ("rebalance my stocks to Big tech")**: run `portfolio --index big-tech` and say the largest gap in one line, then `plan --mode rebalance`. If it says nothing to do, say so and stop. Otherwise confirm and submit. Selling needs the user's own ask; never rebalance because they asked to invest.

**Invest my pay ("invest 25% of every payment in AI")**: agree a cap per daily pass with the user (a daily pass at `--max 20` can invest up to $140 in a week: say the weekly figure too), run `plan --share 25 --since <current block> --max <cap>` once to start the cursor (it returns nothing to do and a `since`), remember `since`, then offer the automation below.

**Pay a Nest link**: run `pay.mjs <link> <amount> --from <wallet>`, confirm, submit.

## 3. Automations (Bankr console)

Offer only after a first successful run, and record exactly what the user grants. Buying and selling are separate grants: a user who asked to invest their pay has not agreed to scheduled sales.

**Grant A, invest my pay (daily).** Record: wallet, index, share, `--max` per pass (and what that comes to over a week), and that only USDC paid into the wallet counts. Prompt:

> Run a Nest pass for my Bankr wallet <wallet> with the nest skill. GRANT A (recorded): run `plan <wallet> --index <id> --share <pct> --since <stored since> --max <cap per pass>`. Store the returned `since` the moment the plan returns, before submitting anything: a window is never invested twice, and anything not invested stays as USDC. If it returns ok and txs and needsGas is false, and the signing wallet is <wallet>, submit them as the skill says without asking. If anything fails or ok is false, stop and send me its one-line report. Never run two passes at once. After a trade, send me one line: what was bought and the new weights.

**Grant B, rebalance weekly (only if the user asks for scheduled rebalancing).** Record: wallet, index, trigger. Prompt:

> GRANT B (recorded): on Mondays run `plan <wallet> --index <id> --mode rebalance --trigger <bps>`. If it returns txs, needsGas is false and the signing wallet is <wallet>, submit them as the skill says without asking, Never sell stocks outside the index. If a pass stops after its sales went through, store its `recover` command with the hashes of that pass's mined txs filled in, and on the next pass do not rebalance: send me that command and wait for my yes. Stop and report on any failure.

## 4. Honest reporting

- Values are at the Aerodrome pool price; say "at the pool price", not "worth". Stock tokens are issued by Coinbase and are not the shares themselves: no voting rights.
- Never call a plan profitable or promise returns. A rebalance costs pool fees (about 0.05% a swap) and gas.
- If a member is paused by its price gate, say which and why in one line (the `why` field); its share stays as USDC.
- Not available to US persons, as with Base stock tokens generally.

## 5. What this skill refuses

- Trades in stocks without a Chainlink feed or a deep enough pool (they are not in `markets.mjs`).
- Buying when a stock's pool trades above its band over Chainlink, selling below it, or buying when Nest's router refuses to price it.
- Selling stocks that are not in the chosen index, or selling more than can be bought back now.
- Submitting anything the scripts did not produce, any tx without its `gas`, or from a wallet other than the plan's.

## Contracts (reference — `scripts/lib/markets.mjs` is canonical)

- Aerodrome Slipstream SwapRouter (Base): `0x9Ee35Bf1bd69a03c6F0393582030fCe8Bb93D418`
- Nest StockRouter (buy floors and Nest's buy history): `0xac124f448e135DC460ffa08aA8b3C68E7b093c55`
- USDC (Base): `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- Every swap and payment carries Nest's ERC-8021 builder code (`bc_q71lm5s5`) at the end of its calldata.
