# Virar contracts, indexes, fees and risks

All on Base mainnet (chain id 8453). Every contract is verified on Sourcify (exact match). Live values (caps, fees, NAV, the trading window) come from `GET https://virar.greyy.cc/api/state`; the numbers below are the deployed settings and may be changed by the owner within the hard limits noted.

## Contracts

| Contract | Address | What it does |
|---|---|---|
| VirarVault | `0x7573D193B34189F002fa85D41e0Fdf6e191e7764` | Holds every index's assets; deposits, redemptions, the queue, claims, NAV |
| VirarSignalOracle | `0x547bB8dB77956C6Ff93Ce575b243a4a82A9aF105` | Daily target weights posted by the keeper, checked against the caps |
| VirarRebalancer | `0x00cf7B2965D6f47eC1c3F22A4510fa1cc0707cA0` | Nets all indexes' trades and routes the remainder through KyberSwap or Velora, checked against Chainlink |
| VirarStrategyRegistry | `0x278d1E6f4bbDd47F60EB05f3ed5C5F20b9Be439B` | Assets, Chainlink feeds, slots and caps |
| VirarFeeModule | `0x01d5f6DE4f3bc81ea3307316b85e153d82890a34` | Management fee accrual |
| VirarYieldAdapter | `0x2B763d630A141c83CE9E00dd4C3567e89f03F67c` | Lends idle USDC on Aave V3 Base |
| USDC (Base) | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | Deposit asset; approve the vault before a deposit |

## Indexes (the `index` parameter of /api/tx)

| id | Index | Setting | Rivals | Share token |
|---|---|---|---|---|
| 0 | Virar Flagship | Steady (20% vol target) | chosen daily among ETH, cbBTC, USDC | `0x10298e7D86e89E9D1ad4Fd889cbbA9814c33B479` |
| 1 | AI vs ETH | Steady | ETH | `0x18646a41130f100673120e5242AD9e92932Ed043` |
| 2 | Saylor Trade | Steady | cbBTC | `0x63d01632C2c8FE772ad62708DBD52F97095e5733` |
| 3 | Defensive | Steady | USDC | `0x66c36115a6113c047D190162EC8194c4ae392860` |
| 4 | AI vs ETH | High Octane (40% vol target) | ETH | `0x5E858080cDE2d943501cBd7c2c1F71B048E850D7` |
| 5 | Saylor Trade | High Octane | cbBTC | `0x6f41f9E8C2f7a528211040ACD354E1E9b79ccA09` |

## Fees (deployed values; hard limits in brackets)

- Management fee: 0.50% a year, streamed as fee shares (at most 2% a year).
- Instant exit fee: 0.10% on instant redemptions (at most 1%); it stays in the vault for the remaining holders.
- Off-hours fee: 0.50% on instant actions outside US hours, only when the vault runs in 24/5 mode (at most 1%); it stays in the vault.
- Queued deposits and redemptions: no fee.
- No token. Aave V3 interest on idle USDC goes 100% to holders.

## Trading window

- Instant deposits and redemptions need live Chainlink feeds and, in the default US-session mode, US market hours (09:30 to 16:00 New York, weekdays; holidays not modelled). `/api/state` reports `window`, `windowOpen` and `feedsFresh`.
- Outside the window, deposits and redemptions queue for free and settle at the NAV of the first price round after the request; anyone can settle. Settled redemptions are claimed with `action=claim`.
- Instant redemptions are paid from idle USDC, capped by the index's own USDC; larger ones must queue (`INSUFFICIENT_INSTANT_LIQUIDITY`).

## Caps

- Per index: $10k to $15k (deployed), set from measured DEX liquidity; total $400k. `/api/state` → `indexes[].cap`, `tvl`; `/api/tx` refuses deposits above the room left (`CAP_REACHED`).

## Risks (say these when relevant)

- Tracking certificates: Coinbase tokenized stocks track a share price; they are not shares, carry no voting rights and pay no cash dividends. They depend on their issuer and its feeds.
- Not available to US persons.
- Unaudited contracts; one admin wallet owns them and one keeper wallet posts targets and rebalances.
- Backtests are not a promise. Trend rules lose money in reversals.
- Liquidity: tokenized stock pools on Base are small; caps are low on purpose.
- Aave risk applies to the lent USDC.
