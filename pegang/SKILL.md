---
name: pegang
description: Read-only data on Coinbase tokenized stocks on Base (chain id 8453) for a wallet that already holds them. Use when the user asks how many share-equivalent units a wallet holds, what the multiplier of a token such as NVDAc is, whether a multiplier change is scheduled, or which multiplier notices the Pegang agent published. GET requests only; no key, no wallet signature, no transactions.
---

# Pegang (read-only)

Pegang is an independent information tool. It is not affiliated with or endorsed by Coinbase, Base, or any company whose stock is referenced. A Holder Pass shows that a wallet held a token when the pass was issued. It gives no rights in any company and has no monetary value. Pegang does not trade, hold funds, or give investment advice. Coinbase tokenized stocks are available only to persons in eligible jurisdictions outside the United States. Pegang is not affiliated with or endorsed by Bankr.

Pegang reads Coinbase tokenized stocks on Base. It reports positions in share-equivalent units, the units added by distributions
through the token multiplier, and the gap between the pool price and the reference price. Every figure carries the block or time it
was read at. This skill only reads. It never builds, signs or sends a transaction, and it never suggests one.

Base URL: https://pegang.sasateguh.com. Every route below is `GET`, needs no key, and answers any origin. The limit is 60 requests per
minute per client IP; a 429 answer carries a `retry-after` header in seconds. Wait that long before the next call.

## Routes

| Route | Answers |
| --- | --- |
| `GET /v1/tokens` | Monitored tokens with the current multiplier, change counts and pool price |
| `GET /v1/token/<symbol-or-address>` | One token with its multiplier history |
| `GET /v1/multiplier/<symbol>` | Current multiplier, a scheduled change if any, every recorded change with its block |
| `GET /v1/wallet/<address>` | Positions of one wallet: raw balance, share-equivalent units, units added by distributions, pool price, block |
| `GET /v1/notices?since=<id>` | Agent notices after an id, oldest first; pass the returned `next` as `since` on the next call |
| `GET /v1/stats` | Counts published by Pegang; internal wallets are excluded |

Symbols end in a lower-case `c`, for example NVDAc, AAPLc, TSLAc. Addresses are 0x followed by 40 hex characters.

## How to answer

1. Pick the one route that answers the question. A question about one token: `/v1/multiplier/<symbol>`. A question about a
   wallet: `/v1/wallet/<address>`. What changed recently: `/v1/notices?since=0`, then follow `next`.
2. Quote the figures as the API returns them, with the block or time they carry. Units are share-equivalent units, not shares.
3. Link the human page so the user can check it: `https://pegang.sasateguh.com/t/<symbol>` for a token, `https://pegang.sasateguh.com/n/<id>` for a notice.
   Do not link `https://pegang.sasateguh.com/w/<address>` unless the user gave that address.
4. If a route answers 404 or the token is not listed, say so. Do not estimate a missing figure.

## What this skill does not do

- No trading, swaps, orders, prices to act on, or links to trading venues.
- No advice: never say whether to buy, sell or hold, never predict prices, never rate a stock.
- No custody and no transactions. Holding a token gives no rights in a company; a Pegang figure says nothing about ownership of
  shares.
- No private data: Pegang reads public chain data only.

## Examples

A token. User: "What is the NVDAc multiplier now, and is a change scheduled?"

```
GET https://pegang.sasateguh.com/v1/multiplier/NVDAc
```

Answer with `multiplier` and the `readBlock` it was read at, the scheduled change in `pending` if it is not null, and the link
`https://pegang.sasateguh.com/t/NVDAc`.

A wallet the user gives. User: "How many share-equivalent units does 0x<address> hold?"

```
GET https://pegang.sasateguh.com/v1/wallet/0x<address>
```

For each entry in `tokens`, answer with `units` (share-equivalent units, not shares), the units added by distributions in
`dividendUnits` and the block the answer carries. If `pendingTokens` is above 0, say that some tokens are not read yet. Link
`https://pegang.sasateguh.com/w/0x<address>`, which is allowed here because the user gave the address.
