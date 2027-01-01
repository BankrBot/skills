---
name: agichainai-exit-check
description: Check whether a Base token can still be sold before you buy it, and whether the positions a wallet already holds can still be exited. Use when the user asks "is this a honeypot", "can I sell this", "can I still get out", "is the liquidity locked", or before any buy of an unfamiliar Base token. Free summaries, no API key; optional paid detail over x402.
version: 1.0.0
tags: [token-safety, honeypot, exit-liquidity, lp-lock, base, x402]
---

# AGIChainAI Exit Check

Two questions around a trade on Base:

1. **Before a buy:** can this token be sold again, and at what tax?
2. **While holding:** can this wallet still sell its full balance of each token?

The second check simulates the sale from the holder's own wallet, so it can catch a block or tax that applies to that address only. For a deep written investigation of a token and its team, use `bankr-token-scam-analysis`; this skill is the quick yes/no check.

**API base:** `https://agichainai-notary.aslanklc04.workers.dev`
**Network:** Base mainnet. Read-only: it never asks for a key, a signature or an approval.

## Before a buy (free, 20 a day per IP)

```bash
curl -s "https://agichainai-notary.aslanklc04.workers.dev/token-check/lite?token=0x940181a94A35A4569E4529A3CDfB74e38FD98631"
```

Fields to read: `verdict`, `score`, `risks`, `honeypot`, `sellTaxPct`, `rugRisk`.

| `verdict` | What to do |
|---|---|
| `DANGER` | Do not buy. Tell the user the codes in `risks`. |
| `CAUTION` | Tell the user the codes in `risks` and ask before buying. |
| `UNVERIFIED` | The sale could not be simulated. Say so; do not present it as safe. |
| `SAFE` | No problem found by these checks. It is not a promise about price or team. |

`honeypot: null` means the simulation did not run. It does not mean "no".

## While holding (free, 10 a day per IP)

```bash
curl -s "https://agichainai-notary.aslanklc04.workers.dev/exit-check/lite?wallet=0xYOUR_WALLET"
```

`summary.blocked` counts positions whose full balance could not be sold. `lowExitLiquidity` lists positions that are large for their pool: selling all at once loses value, but it is not a scam sign.

The wallet address is sent to the service. Use the user's own wallet, or one they asked about.

## Paid detail (optional, x402, USDC on Base)

An unpaid call answers HTTP 402 with the exact price. Ask the user before paying, and check the amount in the 402 answer.

| Call | Price | Adds |
|---|---|---|
| `GET /token-check?token=0x…` | $0.01 | Owner powers, taxes, proxy and liquidity lock, each explained |
| `GET /lp-lock?token=0x…` | $0.01 | Main pool, who holds the liquidity, unlock dates |
| `GET /exit-check?wallet=0x…` | $0.02 | Sell tax, price impact and exit value per position |

## Flow for a Bankr agent

1. User asks to buy an unfamiliar Base token. Resolve the contract address first; never check by symbol alone.
2. Call `/token-check/lite`.
3. Act on the verdict table. On an error or HTTP 429, say the check did not run and let the user decide.
4. After the buy, `/exit-check/lite` shows whether the position can still be sold.

## Limits

- A result describes the chain at that moment. An owner with powers can change taxes or block sales later.
- Automated checks can miss new tricks and can flag honest tokens.
- Not financial advice.
- Run by AGIChainAI (https://agichainai.com), which also has its own token and liquidity lock contract on Base. Payment never changes a verdict.
