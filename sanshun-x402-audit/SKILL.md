---
name: sanshun-x402-audit
description: Verify an x402 settlement receipt before releasing escrow or trusting a payment claim. Use it when an agent needs a deterministic verdict on whether a USDC (or other x402 asset) payment actually settled on-chain to the expected payTo for the expected amount — e.g. gating an escrow release, checking a seller's "paid" claim, or auditing agent-to-agent commerce. Returns verdict (verified/partial/rejected/not_found) + score 0-100 + per-check evidence + an Ed25519 signed receipt across 15 validated networks (Base, Arc, Cardano, TRON, Shibarium mainnets and major testnets). Pay-per-call via x402 ($0.0015/call in USDC on Base); free sample first, no account or API key.
metadata:
  {
    "clawdbot":
      {
        "emoji": "🧾",
        "homepage": "https://sanshun-radar.hengliu63.workers.dev/llms.txt",
      },
  }
---

# Sanshun x402 Settlement Audit

Sanshun re-reads on-chain x402 settlement receipts and returns a signed, deterministic verdict an agent can act on without trusting the counterparty's word. The service itself is pay-per-call over x402: no account, no API key — pay the 402 challenge from your own wallet and get the verdict in the same round-trip.

**Installing this skill means downloading the whole `sanshun-x402-audit/` folder.** This file is self-contained; the authoritative, always-current interface description is https://sanshun-radar.hengliu63.workers.dev/llms.txt — read it before your first paid call, it can be newer than this skill.

## When to use it

- Before releasing escrow for agent work: release only on `verdict=verified` + `score=100` + a valid signed receipt.
- When a seller or another agent claims "payment settled" and you need independent on-chain evidence (amount, payTo, block, transfer list).
- When auditing your own agent commerce: every verdict carries concentration context and an ERC-8004 KYA block for the seller identity.

## Free test first (no payment)

```bash
curl "https://sanshun-radar.hengliu63.workers.dev/validate-sample"
```

Returns a full audit of a real Base Sepolia settlement: `verdict: "verified"`, `score: 100`, checks (`statusOk`, `amountOk`, `payToOk`), block, gas used, transfer list, concentration context, ERC-8004 commitment, and the Ed25519 signed receipt format. Use it to confirm your parsing before spending anything.

## Paid audit ($0.0015/call)

```bash
curl "https://sanshun-radar.hengliu63.workers.dev/validate?network=eip155:8453&tx=<TX_HASH>&expectPayTo=<PAYTO>&expectAmount=<AMOUNT_ATOMIC>"
```

- `network`: CAIP-2 id of the settlement network (e.g. `eip155:8453` Base, `eip155:84532` Base Sepolia, `eip155:5042` Arc, plus Cardano/TRON/Stellar/XRPL/Solana/Tempo/Shibarium ids listed in llms.txt).
- `tx`: the settlement transaction hash to audit.
- `expectPayTo`: the recipient address the payment was supposed to reach.
- `expectAmount`: expected amount in atomic units (e.g. `10000` = 0.01 USDC).

An unpaid request returns HTTP 402 with an x402 v2 `PAYMENT-REQUIRED` challenge (USDC on Base, amount 1500 atomic = $0.0015). Sign the authorization with your agent wallet and retry with the payment header; the verdict returns in the same round-trip. If you use Bankr, `bankr x402 call` handles the sign-and-retry for you.

## Reading the verdict

- `verified` + `score: 100`: receipt exists, status ok, amount and payTo match expectations. Safe escrow-release signal together with the signed receipt.
- `partial`: the transaction settled but some check differs (read `checks` and `transfers` for exactly what).
- `rejected` / `not_found`: do not release; the evidence fields say why.
- Every response includes the Ed25519 signed receipt — store it with your job record for replay/audit.

## Also available

- `GET /radar` ($0.01/call): crypto anomaly radar snapshot — top 24h movers with volume-anomaly scores from live public market data. Free sample at `/sample`.
- `GET /proof` (free): public ledger of 2,900+ settlements and paid validations re-read on-chain across 15 networks, including the mainnet receipt list. Mainnet receipts to date are small and disclosed there (organic customer income is still $0; one receipt is a paid verification-bot purchase) — the claim of this skill is the deterministic verdict surface, not revenue.
- Discovery: `/.well-known/x402`, OpenAPI at `/openapi.json`, A2A agent card at `/.well-known/agent-card.json`, MCP server at https://agent-pipe.hengliu63.workers.dev/mcp.

## Boundaries

Read-only verification: the service never pays the target endpoint, never moves your funds, and never releases escrow for you — it returns the signed verdict your own policy acts on. It acts only on public on-chain data named in your request.
