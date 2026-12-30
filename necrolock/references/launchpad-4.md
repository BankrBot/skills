# Launchpad #4 (Necrolock) on Base

Read the live configuration rather than trusting this page; it can change for future launches (a coin keeps the terms it launched with).

```ts
import { createLaunchClient } from "@bankr/launch-sdk";
const client = createLaunchClient({ chain: "base", rpcUrl: process.env.BASE_RPC_URL });
const { settings } = client.contracts();
const pad = await settings.pad(4n);      // knobs, switches, payees, vanity, capController, signer
const quotes = await settings.quotes();  // pairs Bankr lists on Base
```

## Configuration as of 2026-12-03 (re-read on chain; BNB Chain #1, Robinhood Chain #4 and Arbitrum #1 have the same knobs)

| Setting | Value |
| --- | --- |
| Pad signer | none (open pad: anyone may launch within the rules). Bankr's own launch signer still checks every launch and refuses one without the builder's pins (`bankrv4unpinned_launch`) |
| Vanity | `0xdead`, 4 nibbles |
| Trading fee (`steadyPips`) | range 1%–2%, default 1% |
| Snipe fee (`startPips`, `decaySecs`) | default 50%, decaying to the trading fee over 20 s |
| Payee | operator wallet, 38.89% of what Bankr leaves (0.35% of each trade at a 1% fee); 50% of the decay surplus |
| Holder share (`holdersBps`) | default 9.09% of the creator side (0.05% of each trade; 0.10% with Bankr's half) |
| Auto-LP (`autoLpBps`) | default 18.18% of the creator side (0.10% of each trade) |
| Creator vesting (`vestBps`) | 15%, 30-day cliff, 365-day vest |
| Wallet cap | 2% of supply for 24 h; cap controller: nobody on Base (BNB Chain pad #1 has one: `0xa73215E8226258e1A367C85A728AD346172d6530`) |
| First buy (`devBuyMaxBps`) | up to 2% of supply |
| Supply | 100,000,000,000 tokens, 18 decimals |
| Takeover | off |

Registration and configuration transactions:

- configure: `0x0064db3c4d3ae7f7b6d32a60c911a4323c36584277d8b3493660cb655e46abc9`
- vanity: `0x049192d05b7dc58c1deafd932a3a1569a80f8f6ee59bea1df506de93dc98242d`

## Reading a coin

```ts
const info = await client.launchInfo(token);
// info.poolId, info.quote, info.hook, info.fees.{buy,sell}.{startPips,steadyPips,decaySecs}
// info.creatorShares[]: { account, sharesWad, creatorShareWad, role: "creator" | "holders" | "autoLp" | ... }
// info.feeRecipients[], info.tradingStart, info.launchpadId
```

For an account that is both the coin's creator and the pad payee, `sharesWad - creatorShareWad` is the payee part.

## Visibility

Bankr's launch index hides every SDK launch from its default list ("SDK launches stay hidden until Bankr lists them"). Query with `visibility: "all"`. Hidden coins still trade and accrue fees.
