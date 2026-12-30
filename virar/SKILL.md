---
name: virar
description: Read and use Virar Index, six onchain indexes on Base that pair Coinbase tokenized stocks (NVDA, META, GOOGL, AMZN, TSLA, MSTR, MSFT, AAPL) with ETH, cbBTC or USDC. Use when the user asks what Virar is holding or what flipped today, wants a slot explained (for example "explain the NVDA slot"), wants to deposit into or redeem from a Virar index ("put $50 in the Flagship", "redeem my Defensive"), wants to claim settled USDC, or asks for their Virar portfolio.
---

# Virar Index

Virar runs six indexes in one shared vault on Base (chain id 8453). Each index is a basket of **slots**; each slot pairs one Coinbase tokenized stock with a **rival** (ETH, cbBTC or USDC). The slot holds the stock while it beats its rival over three lookback horizons and rotates into the rival when it does not. Shares are priced from Chainlink feeds.

**Always say, before any deposit:** Virar shares are tracking certificates on Coinbase tokenized stocks, not shares of any company. Not available to US persons. Contracts are unaudited. Backtests are not a promise.

## Rules for the agent

1. **Never invent numbers.** Every price, score, weight, NAV, fee, balance or cap you state comes from one of the endpoints below, fetched in this conversation. If an endpoint fails, say so and stop.
2. **Always confirm before a transaction.** Show the `summary`, the `notice` and every `warnings` entry from `/api/tx`, list the steps, and wait for an explicit yes. Never submit without it.
3. **Submit the steps in order, one at a time,** each with `waitForConfirmation: true`. If a step fails, stop: do not submit the next one, and do not retry blindly (a failure that returns a `transactionHash` was broadcast).
4. **Do not change the calldata.** Each step's `data` already carries Virar's ERC-8021 Builder Code suffix; submit `to`, `data`, `value` and `chainId` exactly as returned.
5. **Refuse** if the user says they are a US person.

## Endpoints (read only; nothing here signs or sends)

| Endpoint | Returns |
|---|---|
| `GET https://virar.greyy.cc/api/state` | Live protocol state: every index (`id`, `name`, `setting`, `navPerShare`, `tvl`, `cap`, `ret7d`, `ret30d`, `slots`), the trading window (`window`, `windowOpen`, `feedsFresh`), Aave USDC APY, rival scores, partner switches |
| `GET https://virar.greyy.cc/api/tx?action=…&index=…&amount=…&address=…` | Prepared transaction: `{chainId, action, index, mode, summary, details, notice, warnings, steps:[{to, data, value, description}]}` |
| `GET https://virar.greyy.cc/api/portfolio?address=0x…` | The address's positions, P/L (average cost), look-through holdings, pending queue requests, claimable USDC, activity |
| `GET https://virar.greyy.cc/api/rebalances` | Latest netted rebalances with cost against Chainlink |

`/api/tx` parameters:

| Parameter | Values |
|---|---|
| `action` | `deposit` (instant when the window is open, otherwise a free queued request), `redeem` (instant only), `requestRedeem` (queued, free), `claim` |
| `index` | `0` Flagship (Steady, dynamic rivals) · `1` AI vs ETH (Steady) · `2` Saylor Trade (Steady) · `3` Defensive (Steady) · `4` AI vs ETH (High Octane) · `5` Saylor Trade (High Octane). Not needed for `claim` |
| `amount` | USDC with up to 6 decimals. For `redeem` and `requestRedeem` it is converted to shares at the current NAV; `max` redeems the whole position |
| `address` | The user's Bankr wallet address (the one that will sign) |
| `mode` | Optional for `deposit`: `instant` or `queued` (default: instant when possible) |

Errors come back as `{error, code}` with HTTP 400. Codes: `BAD_INPUT`, `CAP_REACHED`, `OUTSIDE_WINDOW`, `INSUFFICIENT_INSTANT_LIQUIDITY`, `INSUFFICIENT_BALANCE`, `NOTHING_TO_CLAIM`. Repeat the `error` text to the user in plain words; it already says what to do instead (for example use `requestRedeem`).

## Capabilities

### "What's Virar doing?" / "What flipped today?"
Fetch `/api/state`. Report, per index the user cares about (default: the Flagship, `dynamicPartners: true`): each slot as **majority first** (`TSLA/USDC` when the stock holds 50% or more, `USDC/NVDA` when the rival does), its `score` (+3, +1, −1, −3) and `stockPct`. For "what flipped", compare `stockPct` with the previous answer in this conversation if you have one; otherwise report `partnerSwitches` (date, stock, from → to) and any slot with `distToFlip.pendingDays > 0` as "about to change". Mention `windowOpen` (instant or queued right now) and `aaveUsdcApy` (USDC only; ETH and cbBTC earn nothing).

### "Explain the NVDA slot"
From `/api/state`, take the slot in the Flagship (or the index the user names): rival and days held, the three votes and `ratioDelta` (how the stock moved against its rival over each horizon, as percentages), the score and stock share, the slot `weight` and `riskShare`, and `distToFlip` (the smallest move in the stock/rival ratio that would flip one vote, plus any confirmation days still pending). Explain in plain words: three votes on whether the stock beat its rival over about 1, 3 and 12 months; the score sets the stock share at 100, 67, 33 or 0%.

### "Put $50 in the Flagship"
1. Get the user's Bankr wallet address.
2. `GET /api/tx?action=deposit&index=0&amount=50&address=<addr>`.
3. Show `summary`, `notice` and `warnings`, list the steps (usually "Approve USDC" then "Deposit" or "Request a queued deposit"), and ask: "Confirm?"
4. On yes, submit each step in order through Bankr (see "Submitting through Bankr").
5. Report each transaction hash. For a queued deposit, say it settles at the next price round at that round's NAV.

### "Redeem my Defensive"
1. `GET /api/portfolio?address=<addr>` to find the position in index 3; if there is none, say so.
2. Try `GET /api/tx?action=redeem&index=3&amount=max&address=<addr>`.
3. If the answer is `OUTSIDE_WINDOW` or `INSUFFICIENT_INSTANT_LIQUIDITY`, explain why and offer the queued route: `action=requestRedeem` (free; settles at the next price round, then the user claims).
4. Confirm, submit, report. For queued redemptions, remind the user to claim later (`action=claim`).

### "My Virar portfolio"
Fetch `/api/portfolio?address=<addr>` and report total value, total deposited, P/L in $ and % (average cost), each position (shares, NAV per share, value, P/L), pending requests (and whether they are ready to settle), claimable USDC, and the look-through split by asset. Offer `action=claim` if `summary.claimable > 0`.

## Submitting through Bankr

Each step is a raw contract call on Base. Submit it exactly as returned:

```bash
bankr wallet submit --to <step.to> --data <step.data> --chain base
```

or with the Wallet API:

```bash
curl -X POST "https://api.bankr.bot/wallet/submit" \
  -H "X-API-Key: $BANKR_API_KEY" -H "Content-Type: application/json" \
  -d '{"transaction": {"to": "<step.to>", "data": "<step.data>", "value": "0", "chainId": 8453},
       "description": "<step.description>", "waitForConfirmation": true}'
```

Raw calldata needs the wallet's **Enable arbitrary contract calls** security setting. If Bankr refuses a step (security scan, untrusted address, disabled arbitrary calls), stop and tell the user; do not re-encode or route around it. The wallet pays its own gas in ETH on Base.

## References

- [references/contracts.md](references/contracts.md): addresses, index ids, fees, trading windows, caps, risks.
- [references/examples.md](references/examples.md): example conversations and calls.
