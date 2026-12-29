---
name: birdeye
description: Read-only onchain market data from Birdeye. Use when the user asks for a token's price, candles, volume, liquidity, holders or security checks, or for a wallet's PnL, on Base, Ethereum, Solana, BNB Chain and other supported chains. Needs a Birdeye API key; token endpoints can also be paid per request with x402.
license: MIT
---

# Birdeye Data

Look up tokens and wallets with the Birdeye Data API. Every endpoint here is read-only. Nothing in this skill trades, signs or moves funds.

## Access

Base URL: `https://public-api.birdeye.so`. Send two headers: `X-API-KEY: $BIRDEYE_API_KEY` and `x-chain` (for example `solana`, `base`, `ethereum`, `bsc`). `x-chain` defaults to `solana`, so always set it for EVM tokens.

Create a key at [data.birdeye.so](https://data.birdeye.so). Read it from the environment. Never print it, and never ask the user to paste it in chat.

## Endpoints

| Need | Endpoint | Chains | Cost |
| --- | --- | --- | --- |
| Find a token address | `GET /defi/v3/search` | All supported | 25 CU |
| Price, volume, liquidity, holder count | `GET /defi/token_overview` | All supported | 18 CU |
| Candles | `GET /defi/v3/ohlcv` | All supported | 25 to 100 CU, by number of candles |
| Contract and supply checks | `GET /defi/token_security` | All supported except Sui | 30 CU |
| Top holders | `GET /defi/v3/token/holder` | Solana, Robinhood | 30 CU |
| Wallet PnL summary | `GET /wallet/v2/pnl/summary` | Solana and most EVM chains | 30 CU |

CU are Birdeye compute units, taken from the key's plan. Some endpoints need the Standard or Lite plan: see the [endpoint reference](https://data.birdeye.so/docs).

## Workflow

### 1. Resolve the token

Use the address when the user gives one. With only a name or ticker, search and show the top matches with address, chain and liquidity. Tickers are not unique, and results can include tokens that no longer trade, so check `volume_24h_usd` too. Ask which one if more than one looks plausible.

```bash
curl -s "https://public-api.birdeye.so/defi/v3/search?chain=base&keyword=DEGEN&target=token&sort_by=liquidity&sort_type=desc&limit=5" \
  -H "X-API-KEY: $BIRDEYE_API_KEY"
```

### 2. Pull only what the question needs

```bash
curl -s "https://public-api.birdeye.so/defi/token_overview?address=$TOKEN" \
  -H "X-API-KEY: $BIRDEYE_API_KEY" -H "x-chain: $CHAIN"

curl -s "https://public-api.birdeye.so/defi/token_security?address=$TOKEN" \
  -H "X-API-KEY: $BIRDEYE_API_KEY" -H "x-chain: $CHAIN"

curl -s "https://public-api.birdeye.so/wallet/v2/pnl/summary?wallet=$WALLET&duration=30d" \
  -H "X-API-KEY: $BIRDEYE_API_KEY" -H "x-chain: $CHAIN"
```

### 3. Check the response

- Treat `success: false` as an error, even with HTTP 200.
- Empty data often means the address was queried on the wrong `x-chain`.
- `null` means unknown. Do not report it as safe or as zero.
- Token security returns different fields per chain. Solana has authority fields and `top10HolderPercent`, a fraction (0.58 is 58%). EVM chains return flags as strings, `"1"` for yes and `"0"` for no, such as `isMintable` and `isHoneypot`.
- `top10_hold_percent` in the holder endpoint is already a percentage.

### 4. Report

Give the token address, chain and time of the query, then the numbers. Separate what the API returned from what you infer.

## Pay per request with x402

The token endpoints above also run without a key. Put `/x402` before the path, for example `/x402/defi/token_overview`. The price is $0.003 in USDC per request, on Base or Solana. The wallet PnL endpoint has no x402 route.

1. Tell the user the route, the number of requests and the total cost. Wait for a yes.
2. Send the request with no key. The server answers `402` with the payment terms.
3. Stop if the amount, token or network differs from what you told the user.
4. Pay with the user's own x402 client. Never ask for a private key or seed phrase.

`GET /x402/discover` lists the supported routes.

## Limits

- Security data is a set of observations. It does not prove a token is safe.
- This is market data, not financial advice.

## Links

- [API docs](https://data.birdeye.so/docs)
- [Birdeye MCP server](https://data.birdeye.so/docs/agents/birdeye-mcp)
- [More Birdeye skills](https://github.com/birdeye-so/birdeye-data-ai)
