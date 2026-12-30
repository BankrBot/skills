---
name: sharefeed
description: Read-only share-equivalent prices for Coinbase B20 tokenized stocks on Base (chain id 8453), and whether a multiplier change is scheduled. Use when the user asks what one share of a stock such as SNDKc or NVDAc costs on Base, what a token's multiplier is, whether a split or dividend multiplier change is coming, or how to read the Sharefeed contracts on Base Sepolia. eth_call reads only; no key, no wallet signature, no transactions.
---

# Sharefeed (read-only)

Sharefeed is an independent project with no link to Base, Coinbase, Bankr or any company whose stock is
referenced. It does not trade, hold funds or give investment advice. Coinbase tokenized stocks are
available only to persons in eligible jurisdictions outside the United States.

A Coinbase B20 token follows ERC-8056: its balance is counted in tokens, and `uiMultiplier()` (18 decimals, 1e18 = one
share per token) says how many shares one token stands for. The Coinbase price feeds on Base price one token, not one share. So:

    share-equivalent price = feed answer × 1e18 / uiMultiplier      (rounded down, same decimals as the feed)

This skill only reads with `eth_call`. It never builds, signs or sends a transaction, and it never suggests one.

## Where to read

Base mainnet RPC: `https://mainnet.base.org` (public; at most one request every 400 ms; on HTTP 429 wait, then stop; on
HTTP 403 stop). Explorer: `https://basescan.org`.

| Token | Token address | Coinbase price feed (AggregatorV3) |
| --- | --- | --- |
| NVDAc | `0xb20000000000000000000078ee7ce2fe4908108c` | `0x04689a41629776563E6822F76f2e57D148d28513` |
| SNDKc | `0xb200000000000000000000397293cb8cda9a10c5` | `0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA` |
| JNJc | `0xb20000000000000000000090658e3f9b29e2f5c2` | none documented |
| PMc | `0xb2000000000000000000008fc2a8c23cf5937b66` | none documented |

Calls on the token (selector in brackets):

| Call | Answers |
| --- | --- |
| `uiMultiplier()` (`0xa60bf13d`) | Multiplier in force now, 18 decimals |
| `newUIMultiplier()` (`0xdc767007`) | Multiplier after the next scheduled change |
| `effectiveAt()` (`0x97a4064f`) | Unix time the scheduled change applies |

Calls on the feed: `latestRoundData()` (`0xfeaf968c`) returns `(roundId, answer, startedAt, updatedAt, answeredInRound)`;
`decimals()` (`0x313ce567`).

Sharefeed contracts on Base Sepolia (chain id 84532, RPC `https://sepolia.base.org`, testnet with mock tokens that mirror
mainnet values) answer the same maths directly:

| Contract | Address |
| --- | --- |
| ShareFeed SNDKc | `0x83d4d839d3cba3d66c86ed38a18aca291e87be3a` |
| ShareFeed NVDAc | `0xc92f17ebd6cf4dfe6c84fd7909855097c881bc91` |
| ShareFeed SNDKc replay (scheduled 1 → 8) | `0xfc4ec10d2b9103df0bcc8d593cf4dfdbee88cc59` |

`latestRoundData()` on a ShareFeed returns the share-equivalent price. `pendingAction()` returns
`(pending, current, next, effectiveAt, secondsUntil)`.

## How to answer

1. Share price of a token on mainnet: read `latestRoundData()` on its feed and `uiMultiplier()` on the token, then divide
   as above. Quote the token price, the multiplier, the share-equivalent price and the feed's `updatedAt` time.
2. Scheduled change: a change is pending only when `effectiveAt > now` AND `newUIMultiplier != uiMultiplier`. Do not treat
   `newUIMultiplier != 0` as pending: SNDKc reports 8 and 8 with an `effectiveAt` in the past. A scheduled change applies
   by time alone and emits no log, so read `uiMultiplier()` live; never cache it across `effectiveAt`.
3. If `updatedAt` is more than 3 days old, say the price is stale. Stock feeds update on trading days only.
4. If a token has no documented feed, give the multiplier and say there is no feed to price it. Do not estimate.
5. Link the human page so the user can check: `https://sharefeed.sasateguh.com` and the token on
   `https://basescan.org/token/<address>`.

## What this skill does not do

- No trading, swaps, orders, lending or links to trading venues.
- No advice: never say whether to buy, sell or hold, never predict prices, never rate a stock.
- No transactions and no signatures, including `checkpoint()` on Base Sepolia.
- Holding a token gives no rights in a company; a share-equivalent price says nothing about ownership of shares.

## Example

User: "What does one SNDK share cost on Base right now?"

```
eth_call 0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA latestRoundData()   -> answer, updatedAt
eth_call 0xb200000000000000000000397293cb8cda9a10c5 uiMultiplier()     -> 8000000000000000000
```

Answer: token price = answer ÷ 10^decimals; share-equivalent price = token price ÷ 8; the time from `updatedAt`; link
`https://basescan.org/token/0xb200000000000000000000397293cb8cda9a10c5`.

Source code and tests: https://github.com/aimanmalib/sharefeed
