---
name: carbium
description: Solana swap quotes and unsigned swap transactions from Carbium's router. Use when an agent is about to swap tokens on Solana and wants a second quote to compare with the one it already has, or when the user mentions Carbium. Quotes need no API key (30 calls a minute per IP address). The swap comes back as an unsigned transaction with a minimum amount out, which the agent's own Solana wallet signs and sends.
---

# Carbium: a second Solana quote

Ask Carbium's router what a Solana swap returns, compare it with the quote you already have, and take whichever returns more. If you take Carbium's, it builds one unsigned transaction and your own wallet signs it.

- **Endpoint**: `POST https://services.carbium.sh` (JSON-RPC 2.0, one call per request)
- **Key**: none needed for 30 calls a minute per IP address. With a key, send it as `x-api-key`.
- **Chain**: Solana only
- **Router fee**: 0.05 % or less, by the pair, already inside the quoted amount. SOL and USDC pay 0.02 %, USDC and USDT nothing. `platformFee` in the answer names the rate and the amount. Without a fee it is missing.

## Usage Examples

- "Before you swap 0.01 SOL to USDC, check what Carbium would return"
- "Get a second quote for 50 USDC to SOL"
- "Swap 0.01 SOL to USDC on Solana, using whichever quote returns more"

## 1. Quote

```bash
curl -s https://services.carbium.sh -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"quote","params":{"src_mint":"So11111111111111111111111111111111111111112","dst_mint":"EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v","amount_in":"10000000","slippage_bps":50}}'
```

| Param | Meaning |
|---|---|
| `src_mint`, `dst_mint` | Input and output mint. For SOL use `So11111111111111111111111111111111111111112`. |
| `amount_in` | Input in base units, as a string: `10000000` is 0.01 SOL. |
| `slippage_bps` | 0 to 5000. 50 is 0.5 %. |

An answer to the call above, from 30 December 2026 (`routePlan` left out):

```json
{
  "jsonrpc": "2.0",
  "result": {
    "srcAmountIn": "10000000",
    "destAmountOut": "606380",
    "minAmountOut": "603348",
    "slippageBps": 50,
    "swapMode": "BaseIn",
    "inputMint": "So11111111111111111111111111111111111111112",
    "outputMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "quoteId": "4391d7e19e921eebb7dc0ef99f8ab366",
    "platformFee": { "amount": "2000", "feeBps": 2, "mint": "So11111111111111111111111111111111111111112" }
  },
  "id": 1
}
```

- `destAmountOut` is what arrives, in base units of the output mint, with the router fee already taken off. Do not subtract it again. Here: 0.606380 USDC.
- `minAmountOut` is the least the swap accepts.
- `quoteId` is valid for 30 seconds.
- If `partial` is `true`, only `srcAmountIn` of your amount would be swapped.

## 2. Compare

Ask both quotes for the same mints, the same input amount and close together in time, since prices move. Compare amounts in base units, as big integers, after each quote's fees. Take whichever returns more. If the other one does, stop here: a quote commits you to nothing.

With a Bankr wallet, the quote you already have can come from `POST /wallet/swap-quote`; see the [bankr](../bankr/) skill.

## 3. Swap

Show the user the input amount, `destAmountOut` and `minAmountOut`, and get a yes. If the quote is over 30 seconds old by then, ask for a new one and compare again. Then build the transaction with its `quoteId` and the public key of the wallet that will sign:

```bash
curl -s https://services.carbium.sh -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"swap","params":{"quote_id":"QUOTE_ID","user_pubkey":"YOUR_SOLANA_ADDRESS"}}'
```

| Field | Meaning |
|---|---|
| `transaction` | One unsigned v0 transaction, base64. Your wallet is the only signer and pays the network costs. |
| `minAmountOut` | The floor the transaction enforces: below it, the swap fails. |
| `priorityFeeLamports` | The priority fee the transaction pays. |
| `rentLamports` | Upper bound on the rent of accounts it opens, or `null` when unknown. |
| `lastValidBlockHeight` | Past this block height the transaction can no longer land. |

## 4. Check, sign, send

1. Check the transaction before signing: `swapRefusals` and `swapBalanceRefusals` in the npm package `@carbium/sdk` (0.2.11 or later) must both return no reason.
2. Sign it with the Solana wallet given as `user_pubkey`. Leave the instructions and the blockhash as they are. Bankr's `/wallet/sign` and `/wallet/submit` are documented for EVM transactions, so use a Solana wallet your agent can sign with.
3. Send it with `sendTransaction` through your Solana RPC and poll `getSignatureStatuses` until it is confirmed or shows an error.
4. If it has not landed, resend the same signed bytes. Build a new swap only once the block height is past `lastValidBlockHeight` and a last status check still finds nothing; otherwise both could land.

A complete Node.js program for these steps is in the recipe at https://carbium.sh/skill/quote.md.

## Errors

Read `error.code` even when the HTTP status is 200.

| Code | Meaning | What to do |
|---|---|---|
| `-32602` | A parameter is missing or wrong | Fix what the message names |
| `-32005` | Over the rate limit | Wait `Retry-After`, then retry |
| `-32051`, `-32054` | No route, or no live pool for the token | Use the quote you already have |
| `-32011` | Momentary | Retry after `Retry-After`, at most 4 tries |

For `swap` refusals see the table at https://carbium.sh/skill/quote.md.

## Safety

- Never send a private key or seed phrase to the API. It needs the public key only.
- Never sign without the user's yes to the amounts.
- Never sign two builds of the same swap while the first can still land.

## Resources

- Quote docs: https://carbium.sh/docs/quote
- Full reference for agents: https://carbium.sh/skill/quote.md
- Carbium's own skills: https://github.com/carbium-sh/skills
