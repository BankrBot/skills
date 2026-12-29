---
name: analyzer-finance
description: Test a crypto trading idea on history before risking money, run market & scam-risk checks, read stock/ETF indicators, or build non-custodial Morpho lending, Polymarket and Hyperliquid perp orders through the Analyzer Finance API (31 products & services, 56 MCP tools, 9 mainnet chains). Use this skill whenever the user wants to backtest a strategy or entry rule on crypto futures, tune stop-loss and take-profit levels, compare perpetual funding rates or open interest across 7 venues (Binance, Bybit, OKX, Bitget, Hyperliquid, dYdX, Lighter), check a token, wallet address or x402 seller for risk before a payment, read DeFi yields, Morpho vaults, stablecoin pegs, network fees, or stock/ETF quotes and correlations, scan closed-candle signals, look for Polymarket and Kalshi price gaps, or build unsigned Morpho, Polymarket, Hyperliquid perp, or Relay swap transactions. Validation, samples, swap quotes and perp builders are free; data and tests are paid per call in stablecoins over x402 v2 or via prepaid X-Credit-Token.
license: MIT
---

# Analyzer Finance: test a trading idea before money is at risk

Analyzer Finance is a hosted, non-custodial market intelligence and transaction-builder API for AI agents (31 products & services across 61 OpenAPI HTTP endpoints, 28 paid x402 routes, 56 MCP tools, and 27 A2A skills). Its main job is to answer one question: what would this rule have done on real history? It also returns quick market and scam-risk checks and builds unsigned transactions/orders for the buyer's own wallet. It never holds a key or funds and never submits a trade on the buyer's behalf.

This skill tells you how to use it well: check for free, show the price, pay only with the user's consent, and report the result as it is.

## What you can buy

| Product | What comes back | Price |
|---|---|---|
| `backtest` | One strategy replayed on history: return, drawdown, trade counts, Sharpe, profit factor | $0.02 per day of history ($0.60 for 30 days) |
| `optimization` | The same strategy across 2 to 250 stop-loss and take-profit combinations, with every trial returned | $0.20 per day of history ($6.00 for 30 days), no fee per combination |
| `signal` | The named patterns that fired on the latest closed candle | $0.02 |
| `snapshot` | Technical, multi-timeframe and risk verdict for one symbol | $0.05 |
| `derivatives` | Funding, open interest, basis and funding-rate gaps across 7 perpetual venues | $0.05 |
| `token_security` | A scam-risk check of an EVM, Arc or Solana token before a swap: a warning level (none, warning, severe) and each finding. It warns, and the buyer decides | $0.02 |
| `prediction_arb` | Polymarket and Kalshi price gaps, search and 24-hour movers | $0.05 |
| `address_risk`, `seller_check` | Flags of one EVM address, or a read of another x402 seller before a payment. Findings only | $0.01 |
| `funding`, `indicators`, `movers`, `prediction_search`, `yields` | Funding of one coin on each venue, indicator values, market movers, prediction markets by text, DeFi pools by yield | $0.01 |
| `correlation`, `market_regime` | Correlation and risk of 2 to 10 markets, or one read of the whole market | $0.02 |
| `stablecoins`, `gas` | Stablecoin prices and peg deviation, or gas price and USD cost on 8 EVM chains | $0.005 |
| `lend_vaults`, `lend_position` | Morpho V1/V1.1/V2 lending vaults for a token & chain (TVL, 7d/30d net APY, fee), or on-chain wallet position & withdrawable liquidity (7 chains) | $0.01 |
| `lend_deposit`, `lend_withdraw` | Unsigned `approve` and ERC-4626 `deposit` / `withdraw` / `redeem` transactions for the buyer's wallet (zero custody, 0% yield share) | $0.02 |
| `stock_quote`, `stock_indicators`, `stock_correlation` | Yahoo Finance stock, ETF and index quotes ($0.005, 1–5 tickers), closed-candle indicators ($0.01, `1h`/`1d`/`1w`), and correlation/beta matrix ($0.02, 2–10 tickers) | $0.005 – $0.02 |
| `predict_order` | Unsigned Polymarket CLOB order, EIP-712 typed data (EOA / Proxy / Safe / Deposit Wallet) and POST body | $0.02 |
| `alerts_plan` | 7-day ($19) or 30-day ($79) alert plan: up to 50 rules across 8 rule kinds with signed HMAC webhooks and 30-day feed | $19 / $79 |
| `perps/*`, `swap/quote`, `tools/position-size` | Free unsigned Hyperliquid mainnet/testnet perp order builders (`0.025%` venue fill builder fee), free Relay swap quote with receiving-token scam check (`35 bps` swap fee), and arithmetic position sizing | Free |

Prices can change. The live catalog is the source of truth, and the free validation call returns the exact price of a request. If a number in this file differs from the catalog, the catalog is right.

## Limits to tell the user about

These limits decide whether the tool fits the job. State the ones that apply before you spend the user's money, not after.

- **Data source.** Crypto backtests, optimizations, signals, snapshots, indicators, movers and correlations run on finalized Binance USDT-M futures candles (plus mapped commodities such as `XAUT`, `XAG`, `CL`, `BZ`); tests do not use candles from Hyperliquid or other execution venues. Stock, ETF and index endpoints (`stock_quote`, `stock_indicators`, `stock_correlation`) read Yahoo Finance candles and may be delayed by 15 minutes or more. There is no unmapped forex feed here. If the user will trade an idea on another venue, say that prices, funding and fills there can differ.
- **Entry rules.** A rule is one of Analyzer's named patterns (for example `RSI Oversold` or `Bullish Engulfing`), or several joined with uppercase `AND`, `OR`, `NOT` and parentheses. It cannot run custom code or custom indicators. An unknown name answers `422` with close matches, at no cost. The `inventory` rows of the live catalog show names that fired recently.
- **Sweeps.** Stop-loss and take-profit values are shared by long and short. One sweep holds 2 to 250 combinations.
- **History.** One day to two years per request, counted in completed UTC days. Timeframes for tests are `5m`, `15m`, `30m`, `1h`, `4h` and `1d`.
- **What a result is.** A historical, in-sample test (`"basis": "historical_in_sample"`). It is not a forecast and not advice. A loss, or zero trades, is a valid result.
- **Non-custodial.** Analyzer never holds keys or funds and never submits an order to an exchange. Morpho lending, Polymarket order, Hyperliquid perp, and Relay swap endpoints return unsigned transactions or EIP-712 messages that the buyer's own wallet reviews, signs and broadcasts.
- **Terms.** A sale is final once payment settles. Output is licensed for internal analysis only, not for redistribution. Read the live terms before the first purchase.

## Workflow

### 1. Start free

```bash
curl -s https://analyzer.finance/api/v1/agent-sales/catalog                     # live prices, queue, networks, recent signals
curl -s https://analyzer.finance/api/v1/agent-sales/samples/backtest-sample-1   # a real delivered result
curl -s https://analyzer.finance/api/v1/agent-sales/terms
```

A sample shows the exact shape of a delivered result, so you can plan the report before you buy anything. Other samples: `optimization-sample-1` and `signal-sample-1`.

### 2. Validate and get the exact price (free)

Wrap the request in `product_input` and name the product:

```bash
curl -s -X POST https://analyzer.finance/api/v1/agent-sales/strategy-preflight \
  -H 'Content-Type: application/json' \
  -d '{"product_input":{"product":"backtest","symbol":"BTC/USDT","timeframe":"1h","pattern_expression":"RSI Oversold","days":30}}'
```

The answer holds `price_usd`, `quantity`, `unit` and the candle `coverage` the run will use. Use `/strategy-preflight` for `backtest` and `optimization`, and `/preflight` for the other five products. Invalid input fails here with `409` or `422` and no charge.

Then tell the user what the run costs and what it will and will not show. Pay only if they agreed to that amount, or if it is inside a budget they already set. The reason is simple: the money is theirs, and a settled sale is final.

### 3. Pay

Pick the route your host supports.

| Route | When to use it | How |
|---|---|---|
| MCP tools (56) | The host speaks MCP | Add `https://analyzer.finance/api/v1/agent-sales/mcp` (Streamable HTTP, `v1.6.0`), or run `npx -y analyzer-agent-mcp` (stdio). Free tools: `list_offers`, `list_products`, `get_sample`, `get_terms`, `validate_input`, `validate_strategy`, `position_size`, `quote_swap`, `get_swap_status`, `build_perp_order`, `build_perp_close`, `build_perp_cancel`, `build_perp_leverage`, `build_perp_fee_approval`, `get_perp_account`. Paid 1-step tools: all 26 `buy_<product>` tools (`buy_backtest`, `buy_optimization`, `buy_signal`, `buy_snapshot`, `buy_derivatives`, `buy_token_security`, `buy_prediction_arb`, `buy_funding`, `buy_indicators`, `buy_lend_vaults`, `buy_lend_deposit`, `buy_stock_quote`, `buy_predict_order`, etc.) plus `buy_alert_plan` and alert-rule tools. Order tools: `get_status`, `get_result`, `get_receipt`, `get_outcome`. A paid tool called with no `payment_signature` returns the payment challenge and charges nothing. |
| Prepaid credit | The host cannot sign a payment | The user buys a pack once ($5, $25 or $100) with one x402 payment to `/api/v1/agent-sales/x402/credits` (or in the browser at `/agents/products/credits/`, or via `examples/credit_pack_x402.py`) and passes the token through the environment as `ANALYZER_CREDIT_TOKEN`. Send it as the `X-Credit-Token` header on any paid call. The stdio MCP bridge reads the same variable. |
| x402 v2 (9 chains / 14 options) | You have an x402 client and a funded wallet | Call any of the 28 `/api/v1/agent-sales/x402/*` endpoints. It answers `402` with a `PAYMENT-REQUIRED` header listing every active network (Base, Solana, BNB Smart Chain, Arbitrum, Polygon, Avalanche, Robinhood Chain, Circle Arc plain + Gateway, OKX X Layer `USDG`/`USDT0`/`USDC`). Sign one option and repeat the same request with `PAYMENT-SIGNATURE`. Standard x402 v2 clients such as `@x402/fetch` do both steps. In Python: `pip install "analyzer-agent-api[evm]"`. |

Paid endpoints take the request body directly, with no `product_input` wrapper:

```text
POST        /api/v1/agent-sales/x402/backtest
POST        /api/v1/agent-sales/x402/optimization
GET or POST /api/v1/agent-sales/x402/signal
GET or POST /api/v1/agent-sales/x402/snapshot
GET or POST /api/v1/agent-sales/x402/derivatives
GET or POST /api/v1/agent-sales/x402/token-security
GET or POST /api/v1/agent-sales/x402/prediction-arb
```

Wallet rules. They protect the user, so keep them even when the user is in a hurry:

- Use a dedicated wallet that holds only a few dollars of stablecoin. Never ask the user to paste a seed phrase or a main-wallet key into the chat.
- Read keys and credit tokens from environment variables (for example `EVM_PRIVATE_KEY` or `ANALYZER_CREDIT_TOKEN`). Do not print them and do not write them into files.
- On Base and Solana the buyer needs only USDC. No gas token is needed.

### 4. Wait for long jobs

`signal`, `snapshot`, `derivatives`, `token-security` and `prediction-arb` answer `200` at once. `backtest` and `optimization` answer `202` with `order_id`, `order_token`, `status_url` and `result_url`.

```bash
curl -s -H "X-Order-Token: $ORDER_TOKEN" https://analyzer.finance/api/v1/agent-sales/orders/$ORDER_ID          # state and progress
curl -s -H "X-Order-Token: $ORDER_TOKEN" https://analyzer.finance/api/v1/agent-sales/orders/$ORDER_ID/result   # final result
```

Wait `progress.retry_after_seconds` between polls. Keep `order_id` and `order_token`: a result stays recoverable for at least 30 days, so a dropped session does not mean paying twice.

### 5. Report honestly

Use the reporting template below. Read the numbers from the delivered result. Do not round a loss into a small win, and do not leave out the trade count.

## Request shapes

Backtest. Defaults when a field is left out: `LONG`, stop-loss 1.5%, take-profit 3.0%, 5x leverage, $10,000 starting capital.

```json
{
  "symbol": "BTC/USDT",
  "timeframe": "1h",
  "pattern_expression": "RSI Oversold AND Bullish Engulfing",
  "direction": "LONG",
  "days": 90,
  "stop_loss_pct": 1.5,
  "take_profit_pct": 3.0,
  "leverage": 5
}
```

Optimization. The default grid is 5 stop-loss values by 5 take-profit values, ranked by `SHARPE`.

```json
{
  "symbol": "BTC/USDT",
  "timeframe": "1h",
  "pattern_expression": "RSI Oversold",
  "days": 30,
  "stop_loss_values": [1.0, 1.5, 2.0],
  "take_profit_values": [2.0, 3.0, 4.0],
  "objective": "SHARPE",
  "constraints": {"min_trades": 5, "max_drawdown_pct": 25}
}
```

- `objective` is one of `NET_PROFIT`, `TOTAL_RETURN`, `WIN_RATE`, `PROFIT_FACTOR`, `SHARPE`, `MIN_DRAWDOWN`, `BALANCED`.
- `constraints` accepts `min_trades`, `max_drawdown_pct`, `min_profit_factor`, `min_return_pct` and `min_win_rate`. A combination that breaks a limit is ranked last. It is not removed.

Instant checks:

```text
GET /x402/derivatives?symbol=BTC/USDT                         one pair across 7 venues
GET /x402/derivatives?mode=top_arb&limit=20                   the largest funding-rate gaps
GET /x402/signal?timeframe=1h&symbol=BTC/USDT                 every pattern that fired on the latest closed 1h candle
GET /x402/snapshot?symbol=BTC/USDT&timeframe=1h
GET /x402/token-security?chain=base&token_address=0x...
GET /x402/prediction-arb?mode=top_arb                         also mode=search&query=... and mode=movers
GET /x402/funding?symbol=BTC/USDT                             funding of one coin on each venue
GET /x402/indicators?symbol=BTC/USDT&timeframe=1h             RSI, MACD, EMA, ATR, bands, VWAP
GET /x402/correlation?symbols=BTC,ETH,SOL                     correlation and risk of 2 to 10 markets
GET /x402/movers?window=24h                                   gainers, losers, most traded
GET /x402/market-regime                                       one read of the whole market
GET /x402/prediction-search?query=fed+rate                    Polymarket and Kalshi markets by text
GET /x402/yields?asset=USDC&chain=base                        DeFi pools by yield
GET /x402/stablecoins                                         stablecoin prices and peg deviation
GET /x402/gas                                                 gas price and USD cost on 8 EVM chains
GET /x402/address-risk?chain=base&address=0x...               flags of one EVM address
GET /x402/seller-check?url=https://...                        another x402 seller, read before a payment
GET /x402/lend-vaults?chain=base&asset=USDC                   Morpho lending vaults with 7d/30d net APY
GET /x402/lend-deposit?chain=base&vault=0x...&wallet=0x...&amount=5000000
GET /x402/lend-position?chain=base&vault=0x...&wallet=0x...
GET /x402/lend-withdraw?chain=base&vault=0x...&wallet=0x...&amount=max
GET /x402/stock-quote?symbols=AAPL,MSFT,SPY                   1 to 5 stock/ETF/index quotes ($0.005)
GET /x402/stock-indicators?symbol=AAPL&timeframe=1d           stock RSI, MACD, EMA, ATR, bands, VWAP
GET /x402/stock-correlation?symbols=AAPL,MSFT,SPY             stock correlation, drawdown & beta
GET /x402/predict-order?token_id=...&side=buy&price=0.52&size=10&max_cost_usd=6&maker=0x...
POST /perps/order                                             free unsigned Hyperliquid mainnet/testnet order
POST /swap/quote                                              free Relay quote + receiving-token risk check
```

A market-wide signal scan that matches no symbol answers `409` and costs nothing.

For explicit date windows, short entries, fees, slippage and the full `run` object, read the OpenAPI schema. Do not guess a field name: validation is free.

## Reading the numbers

- `total_return_pct` and `max_drawdown_pct` are percent values. `0.38` means 0.38%, not 38%.
- For the win rate, compute `win_count / total_trades` yourself. This avoids a unit mistake.
- In an optimization, `trials` holds every combination with its `parameters`, `metrics` and `score`. `best_parameters` is the top one by the chosen objective.
- `datasets` names the exact candles used, with a content hash. Quote the symbol, timeframe and date range from it.

## Reporting template

```text
Test:     <rule> on <symbol> <timeframe>, <first date> to <last date>
Data:     Binance USDT-M futures, closed candles
Result:   return <x>% | max drawdown <y>% | trades <n> (<wins> wins, <losses> losses) | profit factor <pf> | Sharpe <s>
Sweep:    best <SL>/<TP> by <objective> | worst <SL>/<TP> | <k> of <n> combinations ended above zero
Caveats:  in-sample history, not a forecast | <any limit that applies>
Cost:     $<amount> | order <order_id>
```

Leave out the `Sweep` line for a single backtest.

## How to keep the report honest

- **Few trades.** Under about 30 trades, say plainly that the sample is too small to rely on.
- **Best of many.** The top combination of a sweep was picked because it did best on this exact history. That makes it look better than it is. Offer to test the chosen values on a different date window. That is a second paid run, so say so.
- **Other venues.** If the user trades on another venue, repeat that the test used Binance futures candles.
- **Wording.** Say "on this history, with these settings, the rule returned X". Do not say a strategy "is profitable" or "will work".
- **Bad news.** A losing or empty result is the product working. Report it the same way as a good one.

## Links

- Live catalog: https://analyzer.finance/api/v1/agent-sales/catalog
- OpenAPI schema: https://analyzer.finance/api/v1/agent-sales/openapi.json
- Terms: https://analyzer.finance/api/v1/agent-sales/terms
- Docs for agents: https://analyzer.finance/agents/docs/
- Clients, examples and MCP bridge: https://github.com/HarryAnalyzer/analyzer-agent-api
- The same tests with charts, for people: https://analyzer.finance
