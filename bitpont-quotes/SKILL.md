---
name: bitpont-quotes
description: Preview the minimum USDC received and fee breakdown for a Solana SOL to USDC swap or an Ethereum to Base USDC bridge without connecting a wallet.
tags: [quotes, solana, base, swaps, bridges]
---

# Bitpont quotes

Use this for a single read-only estimate. Confirm the direction and amount. Ask for anything missing. These are the only supported routes.

| Request | Route | Input precision |
| --- | --- | --- |
| “How much USDC could I get for 0.01 SOL on Solana?” | `swap` | 9 decimals |
| “What would arrive on Base if I bridge 100 USDC from Ethereum?” | `bridge` | 6 decimals |

## Request a quote

Read [scripts/quote.mjs](scripts/quote.mjs). Run its function in a JavaScript environment with fetch, BigInt and AbortSignal.timeout. On a host with Node.js 20+ run the example from this skill's directory. Pass only the exact decimal string and requested route. The optional third argument is slippage in integer basis points from 1 to 300. Disclose the default of 50 bps (0.50%) when the user omits it.

```sh
node --input-type=module <<'JS'
import {quote} from "./scripts/quote.mjs";
console.log(await quote("swap", "0.01", 50));
JS
```

For the second example call `quote("bridge", "100", 50)`. Never interpolate raw user text into code. If a host cannot run JavaScript, share the relevant review page and say an estimate is unavailable.

Each call sends the fixed asset identities, amount and slippage to the [Bitpont public API](https://www.bitpont.com/developers/api-reference/) at `POST /api/v1/agent/swap/solana/quote` or `POST /api/v1/agent/bridge/quote`. The quote requires no API key, wallet address, funds or sign-in. Never invoke a wallet, prepare a transaction or sign anything.

## Report the result

- Lead with expected and minimum USDC, the destination network and requested slippage. Label both amounts as estimates.
- Show the quoted Bitpont fee in USDC and bps, identifying the input or output side. Keep any extra source fee in ETH separate. Do not subtract fees again or assume the quote covers gas.
- Give the UTC response time and the earliest supplied expiry. A bridge needs a provider deadline. If the swap has no deadline, say expiry is unknown. Discard expired estimates. The helper rejects responses that differ from the local clock by 30 seconds or more.
- Offer the matching review link returned by the helper. It opens the [Solana swap form](https://www.bitpont.com/swap/sol/usdc/#swap-workspace) or the [Ethereum to Base bridge form](https://www.bitpont.com/bridge/ethereum/usdc/base/usdc/#bridgeTicket). Enter the amount again and request a fresh quote. The link carries no amount, wallet address or quote ID. No transfer was submitted.

If the request or validation fails, give no price. This includes incomplete or stale results, missing bridge cost disclosures, and fees that differ from the reviewed [Bitpont terms](https://www.bitpont.com/fees/). A quoted fee cannot establish collection. Never silently change the pair, amount or slippage, pay to retry, or reuse an earlier quote.
