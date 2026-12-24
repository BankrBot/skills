# Chit402 API: receipt door

Live host: **https://api.chit402.com**

## Auth

The public door `POST /v1/chat/completions` needs no API key. Without payment it returns HTTP 402.

## Public paid door: chat completions

| Method | Path | Notes |
|---|---|---|
| `GET` | `/v1/models` | Model list. `xfuel/auto` routes automatically. |
| `POST` | `/v1/chat/completions` | Public x402 door. Bankr pays with `PAYMENT-SIGNATURE`. |
| `GET` | `/.well-known/x402` | Service description and pricing (`min_charge_usd` 0.002). |

### 402 challenge (live excerpt, Dec 23, 2026)

```json
{
  "x402Version": 2,
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:8453",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "amount": "2000",
      "payTo": "0x23f713411c30BBd9A989c9cbC22EB0b55F7f7334",
      "maxTimeoutSeconds": 120,
      "extra": { "name": "USD Coin", "version": "2" }
    },
    {
      "scheme": "exact",
      "network": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
      "asset": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      "amount": "2000",
      "payTo": "ALLdmmAsbUnhHS7x2556449syP5Wz73Gng4gzzLHqsC7",
      "maxTimeoutSeconds": 120
    }
  ]
}
```

`amount` is atomic USDC (6 decimals). `"2000"` = $0.002. House-routed inference can quote more than the floor.

### 200 response (receipt fields)

Headers:

- `x-xfuel-task-id`
- `x-xfuel-verify-url`
- `PAYMENT-RESPONSE`: base64 JSON settlement result, including `transaction`

Body (`xfuel` extension):

```json
{
  "choices": [{ "message": { "role": "assistant", "content": "..." } }],
  "xfuel": {
    "task_id": "chit-...",
    "verify_url": "https://api.chit402.com/receipt/chit-..."
  }
}
```

## Lower-level paid route: task request

| Method | Path | Notes |
|---|---|---|
| `POST` | `/task-request` | Returns 402 without payment. Same x402 handshake. Poll `GET /task-status`. |
| `GET` | `/task-status?task_id=` | Status and `verify_url` |

## Public receipt endpoints (no auth)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/receipt/:id` | HTML receipt page |
| `GET` | `/receipt/:id?format=json` | Public receipt JSON (`chit402.receipt_shell.v1`, `unsigned: true`) with `public_attestation`, `inclusion.proof` and `inclusion.signed_head` |
| `GET` | `/receipt/by-tx?tx=<hash>` | 302 redirect to the receipt for that settlement transaction, once it is released |

## Public receipt JSON (shape)

```json
{
  "schema": "chit402.receipt_shell.v1",
  "unsigned": true,
  "receipt_id": "xfuel-...",
  "task_id": "xfuel-...",
  "payload_version": 10,
  "chain": "base",
  "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  "pay_to": "0x23f713411c30BBd9A989c9cbC22EB0b55F7f7334",
  "amount_gross": "2000",
  "amount_settled": "2000",
  "payment_tx": "0x...",
  "issued_at": "...",
  "inclusion": { "leaf_hash": "...", "proof": [ ... ], "signed_head": { ... } },
  "public_attestation": { "jws": "<ES256 JWS>" },
  "verifier_min": "0.4.9"
}
```

The public attestation is signed over the settled amount, payee, transaction and log position. The payer is not part of the public check.

## Weekly book

https://www.chit402.com/book shows the owner's last 7 days for one agent, opened with the agent id and possession session.
