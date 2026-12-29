---
name: analyzer-finance
description: Test crypto and commodities trading ideas on history, run token/wallet/seller risk checks, compare 7-venue perpetual funding rates, read Morpho lending vaults, or build unsigned Morpho, Polymarket, Hyperliquid perp, and Relay swap transactions via Analyzer Finance (56 MCP tools, x402 v2 on 9 mainnet chains). Validation, samples, swap quotes, and perp builders are free; data and tests are paid per call in stablecoins over x402 v2 or via prepaid X-Credit-Token.
license: MIT
---

# Analyzer Finance: pre-trade checks and strategy backtesting for AI agents

Analyzer Finance is a hosted, non-custodial market intelligence and transaction-builder API for AI agents (56 MCP tools, 27 A2A skills, and x402 v2 across 9 mainnet chains). It checks risk before payments or swaps, compares perpetual funding across 7 venues, replays rules on finalized historical candles, and builds unsigned transactions for the buyer's own wallet. It never holds keys or funds and never submits a trade on the buyer's behalf.

## What you can buy

| Product | What comes back | Price |
|---|---|---|
| `backtest` | One strategy replayed on history: return, drawdown, trade counts, Sharpe, profit factor | $0.02 per day ($0.60 for 30 days) |
| `optimization` | The same strategy across 2 to 250 shared stop-loss and take-profit combinations | $0.20 per day ($6.00 for 30 days), no per-trial fee |
| `signal` | Named patterns that fired on the latest closed candle (`5m` to `1w`) | $0.02 |
| `snapshot` | Technical, multi-timeframe, and risk summary for one symbol | $0.05 |
| `derivatives` | Funding, open interest, basis, and historical spreads across 7 perpetual venues (Binance, Bybit, OKX, Bitget, Hyperliquid, dYdX, Lighter) | $0.05 |
| `token_security` | Scam-risk check of an EVM, Arc, or Solana token: `warning_level` (`none`, `warning`, `severe`) and findings | $0.02 |
| `prediction_arb` | Matching Polymarket and Kalshi price gaps and 24-hour movers | $0.05 |
| `address_risk`, `seller_check` | Reported phishing/scam flags on one EVM address, or inspection of another x402 seller before paying | $0.01 |
| `funding`, `indicators`, `movers`, `prediction_search`, `yields` | Per-venue funding, closed-candle indicators, market movers, prediction market search, DeFi pool yields | $0.01 |
| `correlation`, `market_regime` | Pairwise correlation, beta, and drawdown of 2-10 markets, or overall crypto market regime | $0.02 |
| `stablecoins`, `gas` | USD stablecoin peg deviations or gas cost estimates across 8 EVM chains | $0.005 |
| `lend_vaults`, `lend_position` | Morpho V1/V1.1/V2 vaults (TVL, 7d/30d net APY, fees) or on-chain wallet position (7 EVM chains) | $0.01 |
| `lend_deposit`, `lend_withdraw` | Unsigned `approve` and ERC-4626 `deposit` / `withdraw` / `redeem` transactions (0% yield share) | $0.02 |
| `predict_order` | Unsigned Polymarket CLOB order, EIP-712 typed data, and request body | $0.02 |
| `alerts_plan` | 7-day ($19) or 30-day ($79) alert plan (up to 50 rules, signed HMAC webhooks, 30-day event feed) | $19 / $79 |
| `perps/*`, `swap/quote`, `tools/position-size` | Free unsigned Hyperliquid mainnet/testnet perp order builders (0.025% fill builder fee), free Relay swap quotes with receiving-token warning check (35 bps swap fee), and position sizing | Free |

Prices can change. Always check the live catalog (`GET /api/v1/agent-sales/catalog`) or free preflight calls before paying.

## Free discovery and preflight

```bash
curl -s https://analyzer.finance/api/v1/agent-sales/catalog
curl -s https://analyzer.finance/api/v1/agent-sales/products
curl -s https://analyzer.finance/api/v1/agent-sales/samples/backtest-sample-1

curl -s -X POST https://analyzer.finance/api/v1/agent-sales/strategy-preflight \
  -H 'Content-Type: application/json' \
  -d '{"product_input":{"product":"backtest","symbol":"BTC/USDT","timeframe":"1h","pattern_expression":"RSI Oversold","days":30}}'
```

## Payment rails (zero signup)

- **x402 v2 (9 mainnet chains, 14 payment options):** Base, Solana (gasless SPL USDC, `feePayer`-sponsored, 20,000 CUs), BNB Smart Chain (`USDT`, `USDC` Permit2, `USD1` EIP-3009), Arbitrum One, Polygon (native USDC), Avalanche C-Chain, Robinhood Chain (`USDG`), Circle's Arc (`USDC` EIP-3009 + Circle Gateway nanopayment), and OKX X Layer (`USDG`, `USDT0`, native `USDC`).
- **Prepaid credit:** Buy a `$5` (+10%), `$25` (+20%), or `$100` (+30%) pack at `/api/v1/agent-sales/x402/credits` and pass `X-Credit-Token`.
- **MCP (Streamable HTTP, v1.6.0, 56 tools):** `https://analyzer.finance/api/v1/agent-sales/mcp` or `npx -y analyzer-agent-mcp`.
- **A2A (v1.0 & v0.3, 27 skills):** `https://analyzer.finance/.well-known/agent-card.json`.

## Key routes

```text
POST        /api/v1/agent-sales/x402/backtest
POST        /api/v1/agent-sales/x402/optimization
GET or POST /api/v1/agent-sales/x402/signal?timeframe=1h&symbol=BTC/USDT
GET or POST /api/v1/agent-sales/x402/snapshot?symbol=BTC/USDT&timeframe=1h
GET or POST /api/v1/agent-sales/x402/derivatives?symbol=BTC/USDT
GET or POST /api/v1/agent-sales/x402/token-security?chain=base&token_address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
GET or POST /api/v1/agent-sales/x402/funding?symbol=BTC/USDT
GET or POST /api/v1/agent-sales/x402/indicators?symbol=BTC/USDT&timeframe=1h
GET or POST /api/v1/agent-sales/x402/correlation?symbols=BTC,ETH,SOL&timeframe=1h&bars=168
GET or POST /api/v1/agent-sales/x402/movers?window=24h&limit=10
GET or POST /api/v1/agent-sales/x402/market-regime
GET or POST /api/v1/agent-sales/x402/address-risk?chain=base&address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
GET or POST /api/v1/agent-sales/x402/seller-check?url=https://analyzer.finance/api/v1/agent-sales/x402/snapshot
GET or POST /api/v1/agent-sales/x402/yields?asset=USDC&chain=base&limit=10
GET or POST /api/v1/agent-sales/x402/stablecoins?limit=20
GET or POST /api/v1/agent-sales/x402/gas
GET or POST /api/v1/agent-sales/x402/prediction-search?query=fed+rate&limit=5
GET or POST /api/v1/agent-sales/x402/prediction-arb?mode=top_arb&limit=20
GET or POST /api/v1/agent-sales/x402/lend-vaults?chain=base&asset=USDC&limit=5
GET or POST /api/v1/agent-sales/x402/lend-position?chain=base&vault=0x...&wallet=0x...
GET or POST /api/v1/agent-sales/x402/lend-deposit?chain=base&vault=0x...&wallet=0x...&amount=5000000
GET or POST /api/v1/agent-sales/x402/lend-withdraw?chain=base&vault=0x...&wallet=0x...&amount=max
GET or POST /api/v1/agent-sales/x402/predict-order?token_id=...&side=buy&price=0.52&size=10&max_cost_usd=6&maker=0x...
POST        /api/v1/agent-sales/perps/order
POST        /api/v1/agent-sales/swap/quote
```

## Limits and honest reporting

- Backtests, optimizations, signals, snapshots, indicators, movers, and correlations run on finalized Binance USDT-M futures candles (plus mapped commodities such as `XAUT`, `XAG`, `CL`, `BZ`), not Hyperliquid or other execution venue candles.
- Results are `historical_in_sample` — never forecasts or financial advice. Report trade count, drawdown, fees, and losses plainly.
- Risk checks return findings (`warning_level`), never an approval.
- Long jobs (`backtest`, `optimization`) return `202` with `order_id` and `order_token`; poll `GET /api/v1/agent-sales/orders/{order_id}/result` with `X-Order-Token`.
- Sales are final once settled on-chain; invalid inputs fail (`409`/`422`) before payment.

## Links

- Agent docs: https://analyzer.finance/agents/docs/
- OpenAPI: https://analyzer.finance/api/v1/agent-sales/openapi.json
- Terms: https://analyzer.finance/api/v1/agent-sales/terms
- Repo & SDKs: https://github.com/HarryAnalyzer/analyzer-agent-api
- Web platform: https://analyzer.finance