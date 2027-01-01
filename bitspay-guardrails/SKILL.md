---
name: bitspay-guardrails
description: Spending guardrails, approval thresholds, vendor whitelists, and audit trails for AI agent payments. Use whenever an agent is about to move money on behalf of a business - not for paying yourself, for controlling what the agent is allowed to pay.
---

# BITSPay Guardrails

> x402 moves money. BITSPay governs how agents move it.

An agent wallet with hard limits. Every payment passes through 10 rules before it is allowed to
leave. Anything over the approval threshold stops and waits for a human. Everything is logged.

## When to use

- You are an agent about to send a payment for a business (supplier, API, SaaS, payroll, materials).
- You need a spending cap you cannot talk yourself past.
- You need a receipt: who approved, when, under which rule.

Do **not** use for: personal transfers, custody of funds, or anything needing KYC. BITSPay never
holds keys and never takes custody - it is a control layer in front of the payment.

## Setup

```bash
export BITSPAY_API_URL="http://localhost:3010"   # or your deployment URL
export BITSPAY_TOKEN="<business JWT from /v1/auth/login>"
```

Register or log in first:

```bash
curl -s -X POST $BITSPAY_API_URL/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Acme LLC","email":"ops@acme.com","password":"<8+ chars>"}'

TOKEN=$(curl -s -X POST $BITSPAY_API_URL/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ops@acme.com","password":"<password>"}' | jq -r .token)
```

## Create a governed wallet

```bash
curl -s -X POST $BITSPAY_API_URL/v1/wallets/create \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{
    "name": "Supplier payments",
    "rules": {
      "perTxnMaxCents": 250000,
      "dailyCapCents": 500000,
      "weeklyCapCents": 2000000,
      "monthlyCapCents": 8000000,
      "approvalThresholdCents": 50000,
      "maxTxnsPerHour": 10,
      "cooldownMinutes": 15,
      "requireMultisig": 0
    },
    "categories": ["materials", "api", "vendor"],
    "whitelist": ["0xTreasuryAddress", "SupplierWalletAddress"]
  }'
```

Returned `wallet.id` is the wallet you pay from.

## Pay (guardrails run on every call)

```bash
curl -s -X POST $BITSPAY_API_URL/v1/wallets/$WALLET_ID/pay \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{
    "amountCents": 120000,
    "currency": "USD",
    "recipientAddress": "SupplierWalletAddress",
    "recipientName": "Shenzhen Tooling Co",
    "category": "materials",
    "description": "PO 4471 deposit"
  }'
```

- **201 with `{"transaction": ...}`** - allowed and executed.
- **403 with `guardrailResult`** - blocked. The response names the rule that fired. Do not retry
  with `forceApproved`; surface it to the human.
- **`status: "pending_approval"`** - over the approval threshold. A human approves:

```bash
curl -s -X POST $BITSPAY_API_URL/v1/wallets/$WALLET_ID/pay/$TXN_ID/approve \
  -H "Authorization: Bearer $TOKEN"
```

## The 10 guardrails

1. Per-transaction maximum
2. Daily cap
3. Weekly cap
4. Monthly cap
5. Velocity (max transactions per hour)
6. Cool-down between large payments
7. Category restrictions (allow/block by category)
8. Vendor whitelist (recipient must be listed)
9. Approval threshold (default $500 - human sign-off above it)
10. Multi-sig threshold (optional, for high value)

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/v1/auth/register` | Create business account |
| POST | `/v1/auth/login` | Get JWT |
| POST | `/v1/wallets/create` | Wallet + rules + categories + whitelist |
| POST | `/v1/wallets/:id/pay` | Pay (guardrails enforced) |
| POST | `/v1/wallets/:id/pay/:txnId/approve` | Human approves pending payment |
| GET | `/v1/wallets/:id/balance` | Balance |
| GET | `/v1/wallets/:id/transactions` | Transaction history |
| POST | `/v1/wallets/:id/rules` | Update guardrails |
| POST | `/v1/wallets/:id/whitelist` | Update vendor whitelist |
| GET | `/v1/wallets/:id` | Wallet + rules |
| POST | `/v1/escrow/create` / `/:id/release` | Escrow create and release |
| POST | `/v1/disputes/create` | Open a dispute |
| GET | `/v1/compliance/audit` | Audit trail |
| GET | `/v1/compliance/report` | Compliance report |
| GET | `/v1/accounting/export` | QuickBooks IIF / Xero CSV |

## Verify before you pay

If the payment is to a new supplier, check it before calling pay:

1. Reputation screen (sanctions / forced labour / registry): the BITS verification endpoint.
2. Whitelist the address once it passes.
3. Then pay through the guardrailed wallet.

## Ground rules for the agent

- Never raise your own limits. Only the human owner edits rules (`/rules`, `/whitelist`).
- Never use `forceApproved: true`.
- A 403 is a stop, not a retry.
- Print the `guardrailResult` verbatim when blocked.
