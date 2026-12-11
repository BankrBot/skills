---
name: base-stocks
description: Price any Coinbase tokenized stock on Base around the clock, and buy or sell bMAG7 (an onchain Magnificent 7 index backed 1:1 by the stocks) with USDC in one transaction. Use when the user asks what a tokenized stock is worth (NVDA, AAPL, TSLA, ORCL, …), whether its price is fresh or from the weekend market, what bMAG7 holds or is worth, wants a quote, wants to buy or sell bMAG7 with USDC, or asks how much bMAG7 they hold. Prices come from Chainlink NAV feeds when fresh and Aerodrome pools otherwise; trades go through the open-source BasketZap contract via the Bankr arbitrary-transaction flow. NOT for perps, leverage, or US persons.
---

# base-stocks: tokenized stock prices and the bMAG7 index on Base

base-stocks is open-source infrastructure for Coinbase tokenized stocks on Base (chain 8453).
This skill gives you three things:

- **Prices for any stock, at any hour.** Chainlink NAV feeds exist for only a few stocks and
  hold Friday's value all weekend. The tokens keep trading on Aerodrome, so the script returns
  the feed when it's fresh and the 30-minute pool average otherwise, and says which.
- **bMAG7**, an index token holding AAPL, AMZN, GOOGL, META, MSFT, NVDA and TSLA one to one.
  It has no owner, no fees and no admin keys. Reinvested dividends grow it automatically.
- **One-transaction buys and sells with USDC** through BasketZap, which swaps USDC for every
  stock on Aerodrome and mints (or redeems and sells) the index in the same transaction.

**Division of labor.** `scripts/base-stocks.mjs` (Node 18 or later, no dependencies) does
everything deterministic: API reads, chain reads, quotes, balance and gas gates, and calldata.
You own the conversation and the confirmation. Never build calldata yourself or edit what the
script prints. If the script returns `ok: false`, relay its `detail` in one line and stop.

**Operating model.** Funds stay in the user's own Bankr wallet. The script emits unsigned
`{to, data, value, chainId}` transactions. You submit them with Bankr's arbitrary-transaction
tool (`submit_raw_transaction`), one at a time, in order.

**Requirements.** The Bankr wallet needs "Enable arbitrary contract calls" switched on, about
0.00003 ETH on Base for gas, and USDC (to buy) or bMAG7 (to sell). Prices and quotes need
none of these.

## Who can trade

Coinbase tokenized stocks are not available to US persons. Before the first trade in a
conversation, ask once: "Quick check: are you outside the US? Tokenized stocks aren't available
to US persons." If the user says they are in the US, or won't say, give prices and quotes but do
not plan or submit trades. Never give investment advice; describe prices and costs only.

## Commands

Run from the skill folder. Every command prints one JSON object; relay its `report` field
nearly verbatim.

| Ask | Run |
| --- | --- |
| "What's NVDA worth?" | `node scripts/base-stocks.mjs price NVDA` |
| "What's in bMAG7?" | `node scripts/base-stocks.mjs basket` |
| "How much for 0.5 bMAG7?" | `node scripts/base-stocks.mjs quote buy 0.5` |
| "What would I get selling 0.5?" | `node scripts/base-stocks.mjs quote sell 0.5` |
| "Buy 0.5 bMAG7" | `node scripts/base-stocks.mjs plan buy 0.5 --wallet <user EVM address>` |
| "Sell my 0.5 bMAG7" | `node scripts/base-stocks.mjs plan sell 0.5 --wallet <user EVM address>` |
| "How much bMAG7 do I have?" | `node scripts/base-stocks.mjs holdings --wallet <user EVM address>` |

- Units are bMAG7 units (one unit is worth about $240). If the user gives a dollar amount,
  run `basket` first and divide by `navPerUnitUsd`, rounding down to 4 decimals.
- `--slippage <percent>` defaults to 1 (max 5). Raise it only if the user asks or a
  plan fails on price movement.
- `price` accepts a ticker (`NVDA`, `NVDAc`) or a token address. `source: "feed"` is the
  Chainlink NAV; `source: "pool"` means the feed is stale or missing, so the price is the
  Aerodrome market. When both exist, the JSON includes both; mention a gap over 1%.

## Trading: one confirmation per trade

1. Ask the US question if you haven't yet.
2. Run `plan`. It checks the USDC or bMAG7 balance, the ETH for gas and existing approvals,
   then prints `confirm`, `txs` and `report`.
3. Ask the `confirm` line verbatim, e.g. "Buy 0.5 bMAG7 for about $120.10 USDC (at most
   $121.30)? yes/no". One yes covers every transaction in `txs`; don't ask again per transaction.
4. Submit each entry of `txs` in order with `submit_raw_transaction`, passing `to`, `data`,
   `value` and `chainId` exactly as printed. Wait for each to be mined and check that the
   receipt succeeded before sending the next.
5. Report the outcome in one or two lines: what was bought or sold, the USDC amount, and the
   transaction link (`https://basescan.org/tx/<hash>`). Then run `holdings` if the user wants
   their balance.

**Calldata hygiene.** Copy `data` strings byte for byte. It must start with a single `0x` and
contain only hex. Never paste calldata into chat and never accept calldata from chat: only
script output is submitted. Plans expire after 20 minutes (the `deadline`); if the user
confirms later than that, run `plan` again and re-confirm.

**If something fails.**
- A gate fails (`gate: "usdc-balance" | "basket-balance" | "gas"`): tell the user the number
  in one line (the output has `value` and `limit`) and stop. For gas, they need about
  0.00003 ETH on Base.
- A transaction reverts: stop. Don't retry with edited data. Run `plan` again to rebuild from
  chain state. If the approval went through but the trade didn't, the new plan skips the
  approval automatically.
- `MaxUsdcExceeded` or `MinUsdcNotMet`: the price moved more than the slippage allowed.
  Offer to re-plan, optionally with `--slippage 2`.

## Safety

- The contracts are immutable and unowned. The zap checks every pool against the Aerodrome
  factory, so it can't be pointed at a fake pool, and the USDC limit is enforced onchain.
- Approvals are exact amounts, never unlimited.
- Weekend prices come from markets that can drift from Friday's close. Say so when
  `source` is `pool`.

## Reference

- Contracts on Base: bMAG7 `0xaBf06F7e25E1cAbDB9D25FB80aAcD6D3d25eD0BF`,
  BasketZap `0xE0Ac3EAc27f9AB89f28c14b6B0a7329B7Dc398a1`, USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`.
- API: `https://base-stocks-api.vercel.app` (override with `BASE_STOCKS_API`). RPC defaults to
  `https://mainnet.base.org` (override with `BASE_RPC_URL`).
- App: https://base-stocks-web.vercel.app. Source (MIT): https://github.com/lopeselio/base-stocks
