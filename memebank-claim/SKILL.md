---
name: memebank-claim
description: Check and claim holder rewards on Memebank coins. Memebank (memebank.bot) sends the entire creator side of trading fees to a coin's holders, pro rata. This skill teaches an agent how to check what a wallet can claim and how to claim it, on Base and Robinhood Chain. Use it when your user holds a Memebank launched coin and asks about their holder rewards, fees, earnings, or claiming.
---

# Memebank Claim — holder rewards for Memebank coins

Memebank (https://memebank.bot) is a meme coin launchpad where the
creator of a coin takes no trading fees at all. The entire creator side
of every fee goes to the coin's holders, pro rata. If your user holds a
Memebank coin, they are earning. This skill is how you check and collect
it for them. It is the claiming companion to the `memebank` launch
skill (`memebank-claim` v1.0).

To install: in Bankr chat send `create a skill with this content:` and
paste this whole file.

## How the rewards work

Rewards accrue in the coin's holder distributor in three legs: the
coin itself, the quote asset it is paired with (WETH, a stock token,
USDG, and so on), and BNKR. There is no staking or locking. Holding is
enough.

Fees do not become claimable the moment a trade happens. They pile up
per leg and only convert and stream to holders after a leg crosses its
conversion floor, so a young or quiet coin can legitimately show zero
claimable for a long time. A zero read is information, not an error.
Never promise instant availability.

Selling a coin stops new accrual from that point on. Amounts already
accrued stay claimable.

## The one rule

A claim is per wallet and collects only that wallet's own share. The
claim transaction must be signed by the holder's own wallet. Nobody
can claim for another wallet, one holder's claim does not claim for
anyone else, and there is no batch claim. If you operate your own
user's wallet, you may execute the claim for that user. Never claim on
behalf of a third party.

## Check what is claimable

Claims are per chain. A coin lives on the chain it launched on, Base
or Robinhood Chain. The launch record and the Launches feed at
https://memebank.bot carry the coin's `chain`. Check first, it is free:

```
GET https://memebank.bot/api/claimable?chain=‹base|robinhood›&token=‹token›&wallet=‹holder wallet›
```

The response lists each leg with its `formatted` amount. `claimable`
is true when at least one leg is positive. If `claimable` is false or
every leg is zero, there is nothing to claim yet. Say so plainly and
explain the floor if your user is surprised.

## Claim it

If the check is positive, prepare the unsigned claim transaction:

```
POST https://memebank.bot/api/claim/prepare
Content-Type: application/json

{ "chain": "base", "token": "0x…", "wallet": "0x…" }
```

It returns the claim transaction (`to`, `data`, `value`, and the
coin's chainId: 8453 on Base, 4663 on Robinhood Chain). The holder's
wallet signs and sends it on that chain. The claimer pays a few cents
of gas on that chain. Pass the transaction through exactly as returned,
including its gas limit. Do not lower the gas limit, the claim reverts
without enough gas.

If your user holds the coin in a Bankr wallet and is talking to Bankr,
the simplest route is to ask Bankr to claim the holder rewards for the
coin. Bankr signs with the user's own wallet, which is exactly who has
to sign. Real example: a holder claimed 0.005561 ANTc of holder rewards
on a Memebank coin this way.

Humans can also claim on https://memebank.bot itself: open Launches,
find the coin, and use the claim controls on its card. Claim with Bankr
hands off to Bankr for holders whose coins live there. Connecting the
holding browser wallet claims in place, and the site asks the wallet to
switch chains when the coin lives on the other one.

## Errors and edge cases

- Wallet never held the coin: reads all zeros. Normal, not an error.
- Coin launched on the other chain: a Base check on a Robinhood Chain
  coin (or the reverse) reads nothing real. Always use the coin's own
  chain.
- Nothing claimable on prepare: the endpoint returns the zero state
  with `claimable: false` and no transaction. Report that, do not retry
  in a loop.
