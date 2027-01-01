---
name: txguard
description: "Pre-sign security check for Bankr agents: before buying, swapping or approving a token, or signing a transaction or EIP-712 message, ask TxGuard to simulate it on live chain state and return ALLOW, WARN or BLOCK with reasons. Free verdicts for token honeypot/sell-tax checks, transaction simulation, address screening and typed-data (Permit/Permit2) checks on Base, Ethereum, Arbitrum, Optimism, Polygon, BSC, Solana and more. Optional paid forensic reports over x402 (0.005-0.05 USDC on Base). Use when the user asks whether a token is safe, a honeypot, a scam or rug, or before any swap, approval or signature to an unfamiliar contract."
metadata:
  version: "1.0"
  updated: "2027-01-01"
---

# TxGuard: pre-sign security checks

TxGuard simulates tokens, transactions, addresses and signatures on live chain state and answers `ALLOW`, `WARN` or `BLOCK`. The verdict endpoints below are **free and need no payment, account or API key**.

Use it before the agent buys or swaps into an unfamiliar token, approves a spender, sends funds to a new address, or signs EIP-712 typed data.

## When to use

- The user asks "is this token safe?", "is it a honeypot?", "can I sell it?", "is this a scam/rug?".
- Before a swap into a token the agent has not traded before.
- Before signing an approval, a transaction built by a third party, or typed data (Permit, Permit2, Seaport, EIP-3009).
- Before sending funds to an unknown address.

## 1. Token check (free)

```bash
curl -sS -X POST https://txguard.app/v1/token-check \
  -H "Content-Type: application/json" \
  -d '{"chain":"base","token":"0xTOKEN"}'
```

Body: `chain` (for example `base`, `ethereum`, `arbitrum`, `optimism`, `polygon`, `bsc`, `solana`) and `token` (contract address; `tokenAddress` is also accepted). For Solana, pass the mint address and `"chain":"solana"`.

The response contains `verdict` (`ALLOW`, `WARN` or `BLOCK`), `riskScore` (0-100), `riskLevel`, `reasonCodes` and `recommendedAction`.

## 2. Transaction simulation before signing (free)

```bash
curl -sS -X POST https://txguard.app/v1/verdict \
  -H "Content-Type: application/json" \
  -d '{"chain":"base","from":"0xWALLET","to":"0xCONTRACT","data":"0xCALLDATA","value":"0"}'
```

For a swap, pass the unsigned swap transaction exactly as it would be signed (`from`, `to`, `data`, `value`).

## 3. Other free checks

- Address screening: `POST https://txguard.app/v1/address-check` with `{"chain":"base","address":"0xADDRESS"}`.
- EIP-712 / typed-data screening: `POST https://txguard.app/v1/typed-data-check` (see https://txguard.app/docs for the body).
- Remote MCP server (Streamable HTTP, no key): `https://txguard.app/mcp`.

## How to act on the verdict

- `ALLOW`: continue, within the user's normal limits.
- `WARN`: show the reasons to the user and ask before continuing.
- `BLOCK`: do not buy, swap, approve or sign. Tell the user the reasons.
- If the response says the result is incomplete, or the request fails (for example HTTP 503 while a chain RPC is unavailable), retry once; if it still fails, say the check was inconclusive. Never treat a failed check as safe.

TxGuard is a risk screen, not a guarantee and not financial advice. Report the verdict and reasons as returned; do not soften a `BLOCK`.

## Optional paid reports (x402, USDC on Base)

Only if the user wants the full forensic detail. Tell the user the price before paying.

| Endpoint | Price | What it adds |
|---|---|---|
| `POST https://txguard.app/v1/pump-check` | 0.005 USDC | Fast honeypot, sell-tax, liquidity and rug screen |
| `POST https://txguard.app/v1/token-verdict` | 0.01 USDC | Full buy + sell-back simulation, taxes, contract audit, EIP-191 signed report |
| `POST https://txguard.app/v1/preflight` | 0.01 USDC | Full transaction report with asset changes and signed receipt |

Paid calls use the agent's existing x402 payment capability. Always set a maximum payment equal to the price (for example `--max-payment 0.01`). Check that the quote uses scheme `exact`, network Base (`eip155:8453`), USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` and recipient `0xf6C8EdA067CAd4784F1DfB0bf17498795D6C3D60`; if the terms differ, stop before paying. Failed reports are not charged.

## Links

- Site and docs: https://txguard.app , https://txguard.app/docs
- Public benchmark: https://txguard.app/benchmark
- Signature verification: https://txguard.app/verify
- Source (MIT): https://github.com/idioma/txguard
