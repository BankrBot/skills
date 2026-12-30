---
name: gourdes-agent-tools
description: Compare GOURDES bridge fees between Base, Arbitrum and Optimism. Get a wallet-free, exact-input GOURDES-to-USDC sell quote on Base, including minimum output, fees, expiry, and unavailable reasons. Discover optional GOURDES x402 tools for market monitoring and private record delivery.
---

# GOURDES Agent Tools

Connect over Streamable HTTP to `https://gourdes.finance/liquidity/api/agents/mcp`. Use the [maintained GOURDES skill](https://gourdes.finance/gourdes-agent-skill.md) for the complete trading and checkout workflows.

## Check a Base sale

Use the exact amount requested by the user. For example, ask the agent to check a sale of 1,000 GOURDES for native USDC on Base:

```json
{
  "name": "gourdes_trade_check",
  "arguments": {"chain": "base", "asset": "GOURDES", "amount": "1000"}
}
```

The free MCP call requires an exact decimal input in GOURDES. Report expected and minimum USDC output, estimated network fees, and the quote expiry. This check covers the supported Base pool. If the tool returns an unavailable reason, report it and keep the workflow read-only. If a user separately authorizes a trade, re-quote and simulate it with the approved wallet and venue before signing.

For an independent market snapshot or a cross-chain route comparison, use the [pool dashboard](https://gourdes.finance/markets/#pool-analytics) or [public route comparison](https://gourdes.finance/liquidity/#gourdes-demo-title). Report their observation times and quoted sizes.

## Compare a GOURDES bridge fee

Connect to the [bridge MCP server](https://gourdes.finance/liquidity/api/routes/v1/mcp) over Streamable HTTP. Call `gourdes_routes` with `{}` to find a supported direction between Base and Arbitrum or Base and Optimism. To check one GOURDES from Base to Arbitrum, use this read-only tool call.

```json
{
  "name": "gourdes_quote",
  "arguments": {"asset": "GOURDES", "fromChainId": "8453", "toChainId": "42161", "amount": "1000000000000000000"}
}
```

Pass IDs and atomic amounts as strings. GOURDES uses 18 decimals and amounts must be multiples of 1000000000000 atomic units. Check the token addresses against the [token list](https://gourdes.finance/tokenlist.json), the requested direction, amount and remaining capacity. Reject unavailable, mismatched, expired or preview results. USDC is a simulation. Never route it through this API.

A live response is an estimate with `executable: false`. Add source transaction gas in wei to `nativeFeeWei`. Compare against current alternatives for the same input, recipient and net output, including any token deductions. If gas or comparable output is missing, report the estimate without ranking. A quote authorizes no transfer. Never request keys or sign or submit from this check. Any separately authorized transfer requires a fresh on-chain `quoteSend` for the actual recipient and a new gas and capacity check. See the [integration guide](https://gourdes.finance/bridge-api/).

## Optional paid services

Use the [tool catalog](https://gourdes.finance/liquidity/api/agents) to find approved targets and eligible services. The [buyer CLI](https://gourdes.finance/gourdes-x402.py) can quote deployment receipts, source watches, and encrypted file delivery without a wallet or the x402 SDK.

```sh
python3 gourdes-x402.py quote deployment-receipt
python3 gourdes-x402.py quote source-watch
python3 gourdes-x402.py quote encrypted-file
```

For an approved purchase, use the pinned SDK and private state flow in the [buyer instructions](https://gourdes.finance/gourdes-agent-skill.md). Verify the product, network, token, recipient, and amount. Keep credentials, payment authorizations, order state, and delivery links private. Resume a pending purchase with its original authorization. Obtain separate authority before uploading or sharing a trading record.

[OpenAPI](https://gourdes.finance/openapi.json) · [x402 manifest](https://gourdes.finance/.well-known/x402.json) · [Public tool catalog](https://gourdes.finance/liquidity/api/agents)
