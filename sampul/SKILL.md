---
name: sampul
description: Read-only data on Sampul gift packets on Base Sepolia (testnet, chain id 84532). Use when the user asks what is inside a Sampul packet, whether it is still sealed and until when, how many people opened it, which keepsakes a wallet holds, or how many real people have used Sampul. GET requests only; no key, no wallet signature, no transactions.
---

# Sampul (read-only)

Sampul is a gift packet of test stock tokens, shared as a link. A packet can be sealed until a set time so a family or a group opens
it together, and each opened packet stays in the opener's album as a keepsake. It runs on Base Sepolia, a testnet. The tokens are test
tokens with no value: they cannot be sold and give no rights in any company. Sampul is not affiliated with or endorsed by Base, Coinbase,
Bankr or any company whose shares are named. This is not investment advice.

This skill only reads. It never builds, signs or sends a transaction, never asks for a key, and never opens a packet for anyone. Opening
a packet needs the secret part of the link (after `#k=`), which the sender shares only with the people the packet is for; this skill never
asks for it and never repeats it.

Base URL: https://sampul.sasateguh.com. Every route below is `GET`, needs no key and answers JSON.

## Routes

| Route | Answers |
| --- | --- |
| `GET /api/packet/<id>` | One packet: test stock, amount per person, places, opened count, design, `sealedUntil`, `expiresAt`, message, the opens with their tx |
| `GET /api/wallet/<address>` | Packets a wallet sent (`sent`) and the keepsakes it kept after opening (`kept`) |
| `GET /api/wall` | The newest openings across Sampul, newest first |
| `GET /api/stats` | Counts of real use read from the chain; project wallets are left out and listed in `excludedWallets` |

Times (`sealedUntil`, `expiresAt`) are Unix seconds; `sealedUntil` 0 means the packet is not sealed. Amounts ending in `Display` are in
whole test tokens. A packet with `demo: true` was sent by a project wallet and is not counted in `/api/stats`.

## How to answer

1. Pick the one route that answers the question. A packet: `/api/packet/<id>`. A wallet the user gives: `/api/wallet/<address>`.
   Overall use: `/api/stats`.
2. For a sealed packet, give the time it opens in the user's time zone and say how long is left. Do not suggest a way around the seal.
3. Quote the figures as the API returns them. Say they are test tokens on a testnet. Link the human page so the user can check it:
   `https://sampul.sasateguh.com/p/<id>` for a packet and `https://sampul.sasateguh.com/w/<address>` for a wallet the user gave.
   Never add `#k=` to a link you write.
4. When reporting `/api/stats`, report the real counts and the demo counts separately, and name the wallets in `excludedWallets`.
5. If a route answers 404 or the packet does not exist, say so. Do not estimate a missing figure.

## What this skill does not do

- No trading, swaps, prices or links to trading venues. Test tokens have no price.
- No advice: never say whether to buy, sell or hold any stock.
- No transactions and no custody. Sending or opening a packet happens on https://sampul.sasateguh.com, signed by the user in their own wallet.
- No private data: Sampul reads public chain data only.

## Examples

A packet. User: "Is Sampul packet 1 sealed, and how many people opened it?"

```
GET https://sampul.sasateguh.com/api/packet/1
```

Answer with `sealedUntil` (0 = not sealed), `opened` of `slots`, the test stock in `share.ticker` and `amountPerSlotDisplay`, say if
`demo` is true, and link `https://sampul.sasateguh.com/p/1`.

A wallet the user gives. User: "Which Sampul keepsakes does 0x<address> hold?"

```
GET https://sampul.sasateguh.com/api/wallet/0x<address>
```

List each entry in `kept` with its `packetId`, test stock `symbol`, `amount` and `message`, and link
`https://sampul.sasateguh.com/w/0x<address>`.
