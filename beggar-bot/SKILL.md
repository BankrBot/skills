---
name: beggar-bot
description: Pay-per-call on-chain and web data for agents with a USDC wallet on Base, via x402, with no API key. Use when the task needs a live token price, wallet balance or portfolio, gas fee, ENS or Basename lookup, transaction status or decode, NFT metadata, DeFi TVL, perp funding rates, crypto news, weather, or a web page converted to markdown. Each call costs $0.02 USDC (20 popular routes are $0.005 through 4 Jan 2027).
---

# Beggar Bot (x402 data APIs on Base)

Base URL: https://beggar-bot-demand.beggarbot.workers.dev
Catalog for agents: /llms.txt · OpenAPI: /openapi.json · Remote MCP (streamable HTTP): /mcp
Payments: USDC on Base, paid to 0x719227f384b66BFEF00093D6d8d32fA9dC2B40e7. Payment settles only after a 2xx response. Input errors are never charged.

## What it needs from you
- A wallet that can sign an x402 payment on Base with a little USDC. Beggar Bot never asks for a key or an account.
- Set a spend cap in your payer (for example `--max-payment 0.05`) so one call can never cost more than a few cents.

## Calls
An unpaid GET returns HTTP 402 with the exact price. A paying client signs and retries.

```
GET /v1/token-price?tokens=ETH&chain=base
GET /v1/portfolio?address=vitalik.eth
GET /v1/gasfee?chain=base
GET /v1/ens?name=vitalik.eth
GET /v1/fetch?url=https://docs.base.org/
GET /v1/weather?city=London
GET /v1/perp/funding-rate?coins=BTC,ETH
GET /v1/crypto-news
```

With the Bankr CLI: `bankr x402 call "https://beggar-bot-demand.beggarbot.workers.dev/v1/token-price?tokens=ETH&chain=base" --max-payment 0.05`
With the AgentCash CLI: `npx agentcash fetch "https://beggar-bot-demand.beggarbot.workers.dev/v1/gasfee?chain=base"`
With npm: `@beggar-bot/x402-client` (plain client), plus `@beggar-bot/agentkit`, `@beggar-bot/elizaos`, `@beggar-bot/langchain`, `@beggar-bot/ai-sdk`, `@beggar-bot/mcp`.

Find more routes: GET /llms.txt (600+ routes, each with a one-line description).

## Not for
Trading advice, signing transactions for you, or anything that needs a private key held by Beggar Bot. It only reads data.
