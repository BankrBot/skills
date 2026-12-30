---
name: navigator
description: Swap guard for Coinbase tokenized stocks on Base: before a swap (or a basket of up to 10), get ok / warn / block with reasons, the executable Aerodrome price at that size vs 24/7 fair value, a suggested limit and Proof of Stock's issuer / look-alike check. Also check whether a Coinbase tokenized stock on Base (NVDAc, GOOGLc, AAPLc, TSLAc and 26 more) is cheap or expensive right now versus its 24/7 fair value (Hyperliquid HIP-3 perp x Coinbase share multiplier), get the full fair-value record with sources, and get a one-click NAVigator Fair Swap link on Aerodrome. Use before swapping, when an agent needs a pre-trade ok / warn / block, before buying or selling a tokenized stock, when the user asks "is NVDAc cheap now?", "which stock token trades below fair?", or wants a fair price outside US market hours. Read-only, no API key.
metadata:
  {
    "clawdbot":
      {
        "emoji": "🧭",
        "homepage": "https://navigator-stocks.up.railway.app/agents",
        "requires": { "bins": ["curl"] },
      },
  }
---

# NAVigator: fair value for tokenized stocks on Base

NAVigator compares each Coinbase tokenized stock's Aerodrome pool price on Base with a 24/7 fair value:
**fair = Hyperliquid HIP-3 perp price per share × the token's Coinbase share multiplier** (HIP-3 oracle in US market
hours, order-book mid otherwise). Everything is read from one Base block. Nothing here signs or sends a transaction.

Base URL: `https://navigator-stocks.up.railway.app` (not available to US persons; US IPs get HTTP 451).

## Is it cheap right now?

```bash
curl -s https://navigator-stocks.up.railway.app/api/fair/NVDAc
```

Read `gapBps`: pool price vs fair value in basis points.
- `gapBps < 0`: the pool trades **below** fair, so buying is cheap (before the pool fee, `pool.feeBps`).
- `gapBps > 0`: the pool trades **above** fair, so selling is favourable.
- `|gapBps| < 1`: at fair.

Answer the user with the number, the direction word and the time, e.g. "NVDAc pool is 0.8 bps above fair value
($129.38 vs $129.37) as of 20:00 UTC on 7 Dec 2026; pool fee 2.8 bps; verdict at fair." Never call a gap a guaranteed profit.

**Net edge after every cost.** `gapBps` is the pool MID price, before the pool fee and price impact. `netEdge.netBps`
is what a real $1,000 buy nets after the pool fee, price impact, the exit swap, a Hyperliquid hedge (taker fee + spread,
open and close) and gas. On thin pools a large `gapBps` usually has a negative `netEdge.netBps`: say so. Only call a stock
"cheap after costs" when `netEdge.netBps > 0`.

Paper trading, no real money: `curl -s https://navigator-stocks.up.railway.app/api/paper` returns NAVigator's public
paper ledger (simulated hedged $1,000 trades opened only when the net edge is positive; open positions, closed trades with
costs and PnL, win rate) and `edges.rows[]`, the net edge of every stock right now.

Every stock at once, to find the cheapest: `curl -s https://navigator-stocks.up.railway.app/api/fair` and sort
`stocks[]` by `gapBps` ascending.

## Swap guard: one call before a swap

`GET /api/guard?token=NVDAc&side=buy&sizeUsd=1000` (free, 10/min per IP; paid twin `GET /api/x402/guard`, $0.002 USDC; MCP tool `check_swap`) answers `verdict` ok / warn / block with `reasons[]` ({code, level, text}), `fairValue`, `executable` (avgPx and `costVsFairBps` at that size, + = worse than fair), `pool`, `session` and `suggestedLimitPrice`. Defaults: ok when the executable price is at most 50 bps worse than fair, warn up to 150, block above that or when the pool cannot fill; thin pools, US market closed (fair from the 24/7 perp, official NAV held), perp feed issues, pending dividends and fair-value-only tokens add warn reasons. Override with `okBps`, `warnBps`; pass `expectedPrice` and/or `maxSlippageBps` to check against your own price. `proofOfStock` carries Proof of Stock's issuer-list / look-alike answer: `listed`, `not_listed` (worded "Not covered by Proof of Stock's issuer lists (Coinbase, Dinari, Robinhood, Ondo)"; tokens from other issuers land there too), `look_alike` or `unknown`; for buys it also carries Proof of Stock's pre-buy allow / deny / unknown at that size. Report unknown as unknown, never as verified. It is a price-quality check: report the verdict and reasons, never as a recommendation to trade.

Batch: `GET /api/guard/batch?tokens=NVDAc,AAPLc:sell,TSLAc:buy:2500&sizeUsd=1000` (free, 2/min per IP; paid twin `GET /api/x402/guard/batch`, $0.01 USDC; MCP tool `check_swaps`) checks up to 10 swaps (items `TOKEN[:buy|sell][:usd]`) in one call and returns `counts` {ok, warn, block, error} plus one guard result per item. Proof of Stock's issuer check is included per item; its per-swap pre-buy check is not (use the single guard for that).

Embeds for humans: `GET /badge/{symbol}.svg` (live badge) and `GET /embed/{symbol}` (card for an iframe), options `side=sell`, `size=100`.

## Before you recommend a trade

Check these fields in `/api/fair/{symbol}`:
- `fairSource` is `HL_ORACLE` or `HL_MID`. `NONE` means no fair value: say so and stop.
- `flags` is empty. `UNIT_MISMATCH` or `HL_BOOK_WIDE` means do not trust the gap.
- `paused` is false (the issuer can pause a token during a corporate action).
- The quote's `checks.verdict` is not `block` (`GET /api/swap/quote` or MCP `get_trade_checks`); read any `warn` items out.
- `partners.proofOfStock.listed` is true (issuer-listed, via Proof of Stock) and `partners.keldrin.status` is
  `all_checks_passed` (via keldrin). If either is missing, say it could not be verified.
- `corporateAction`: if a dividend is pending (`pendingNow: true`), the stock trades ex-dividend while the token's
  multiplier has not changed yet, so fair value reads low by about `pendingBps`. Use `dividendAdjustedFair` instead.

For a single go / no-go after costs, `GET /api/check/NVDAc?side=buy&amount=1000` (free, 2/min) or the paid twin
`/api/x402/check/NVDAc` returns `decision` (`go`, `caution`, `no-go`, `block`) and `allInVsFairBps`. Live at 20:00 UTC
on 7 Dec 2026, a $1,000 NVDAc buy was `caution`: the hedged round trip was 8.6 bps cheaper than fair, but a
dividend was pending (~19.3 bps until the multiplier adjusts). Re-check before quoting that again.

## Net edge for the user's exact size

```bash
curl -s "https://navigator-stocks.up.railway.app/api/swap/quote?symbol=NVDAc&side=buy&amount=250"
```

Read `net` (all in bps, **+ = worse than fair for the user**):
- `net.allInVsFairBps`: exact Aerodrome execution price vs fair, after the pool fee, price impact and Base gas.
- `net.worstCaseVsFairBps`: the same if the swap only fills at its minimum-received floor (`slippageBps`, default 50).
- `net.hedgedRoundTrip` (buys only): buy here, short the Hyperliquid perp, unwind both: the paper ledger's math. Only
  call a gap "an arbitrage" when `hedgedRoundTrip.netBps > 0`.
Quote it like: "A $250 NVDAc buy is all-in 8.6 bps worse than fair (worst case 58.6 bps worse at 0.5% slippage), as of 20:00 UTC on 7 Dec 2026."

## Markets closed (nights, weekends, US holidays)

The pools trade 24/7 even when NYSE/Nasdaq are shut. Check `session.phase` in the quote (`open`, `off-hours`, `closed`)
or `GET /api/session`. When closed, fair value is the Hyperliquid HIP-3 **mid** × multiplier and the official NAV holds its
last print: `/api/fair/{symbol}` then has `closedHours: true` and `label: "markets closed, NAV held"`. Tell the user that.
If `fairSource` is `NONE` with a `reason` (e.g. Hyperliquid and the pool disagree), there is no fair value: stop.
Track record while closed: `GET /api/afterhours` (after-hours fills scored vs fair, how tightly each pool tracked fair).

## Swap link (deep link into Fair Swap)

Give the user a Fair Swap link; it opens with the stock, side and amount filled in, they review the live quote against
fair value and sign in their own wallet:

`https://navigator-stocks.up.railway.app/swap?symbol=NVDAc&side=buy&amount=100`

`side` is `buy` (amount in USDC) or `sell` (amount in tokens). The response's `swapUrl` already has the right side.
Fair Swap tags every transaction with NAVigator's Base Builder Code (ERC-8021, `bc_xb92aqgn`).

### Running this as a Bankr skill: who gets the Builder Code

ERC-8021 attribution is read from the **end** of the transaction calldata, so the **last Builder Code appended wins**.
If Bankr (or any wallet or agent) re-submits a transaction and appends its own code, attribution goes to that code.
So:
1. **Default, recommended:** do the fair check here, then hand the user the deep link above. They sign on Fair Swap and
   the swap carries NAVigator's code.
2. If the user wants Bankr to execute instead, use Bankr's own swap and say so plainly: "Bankr will route and attribute
   this swap; NAVigator only supplied the fair-value check." Never submit NAVigator's `/api/swap/build` calldata through a
   raw-transaction path that adds another suffix and then claim it is a NAVigator Fair Swap.
3. Never sign or send anything without the user's explicit confirmation of symbol, side, amount and the quoted price.

## MCP (alternative to curl)

Remote MCP server, Streamable HTTP, no key: `https://navigator-stocks.up.railway.app/mcp`.
Tools: `check_swap` (swap guard, one swap: ok / warn / block) and `check_swaps` (batch swap guard, up to 10), `get_gap` (one symbol, or every stock sorted cheapest first), `get_fair_value`, `get_net_quote` (exact quote + net
edge for a size), `get_trade_checks` (issuer list, look-alike, keldrin; `block` = Fair Swap refuses), `get_market_session`,
`get_after_hours`, `get_proof` (shareable proof card for a real fill), `get_swap_link`, `list_stocks`
(see `GET /api/mcp/tools` for the live list).

## Limits and payment

MCP and the free HTTP hooks stay free: `/api/guard` (swap guard, 10/min, then 402), `/api/guard/batch` (2/min, then 402), `/api/fair` (10 calls/min/IP, then 402), `/api/check/{symbol}` (2/min, then 402;
go / caution / no-go / block after costs), `/api/afterhours` (weekend board with a confidence flag).

Paid x402 twins (USDC on Base, always HTTP 402 until paid, exact scheme, CDP facilitator). A Bankr agent can pay with
its x402 support and retry with the `PAYMENT-SIGNATURE` header:

- `GET /api/x402/fair/{symbol}` — $0.001 — fair value for one stock (or `/api/x402/fair` for the list)
- `GET /api/x402/guard?token=NVDAc&side=buy&sizeUsd=1000` — $0.002 — swap guard: ok / warn / block with reasons
- `GET /api/x402/guard/batch?tokens=NVDAc,AAPLc:sell` — $0.01 — batch swap guard, up to 10 swaps
- `GET /api/x402/check/{symbol}?side=buy&amount=1000` — $0.005 — pre-trade go / caution / no-go / block after fee, impact and gas
- `GET /api/x402/snapshot` — $0.01 — all ~30 names, net edge at $1,000, a default-buy decision
- `GET /api/x402/afterhours?days=7` — $0.005 — after-hours board plus confidence and staleness

See `references/api.md` for the full response shapes.

Not investment advice. Prices move between the quote and the swap.
