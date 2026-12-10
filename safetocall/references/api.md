# SafeToCall API reference (answer schema `safetocall/v0.2`)

## Request

```
GET https://safetocall.xyz/v1/contract/{chain_id}/{address}?days={days}
Accept: application/json
```

| Parameter | Rule |
| --- | --- |
| `chain_id` | one of `1`, `8453`, `42161`, `10`, `137`, `56` |
| `address` | `0x` + 40 hex characters |
| `days` | optional integer 1-365, default 7 |

Any other query parameter is rejected with `400` (there is no `deep` option).

Optional request headers:
- `PAYMENT-SIGNATURE`: x402 v2 payment (set by the x402 client, e.g. `bankr x402 call`).
- `X-SafeToCall-Free`: `<checksummed address>:<YYYY-MM-DD>:<signature>` (free tier, see payment.md).

## Responses

| Status | Meaning | Charged |
| --- | --- | --- |
| `200` | answer (see reading-the-answer.md) | yes, or one free-tier call |
| `400` | invalid address, unsupported chain, bad `days` or unknown query parameter | no |
| `402` | payment required; `PAYMENT-REQUIRED` header holds base64 JSON `{x402Version: 2, accepts: [...]}` | no |
| `503` | chain data unavailable | no |

Response headers on free-tier use: `X-SafeToCall-Free-Remaining`, `X-SafeToCall-Free-Tier`, `X-SafeToCall-Free-Rejected` (reason when a free-tier header was not accepted).

## Free endpoints

| Request | Returns |
| --- | --- |
| `GET /v1/verify?message=<message>&signature=<signature>` | whether the signature block is genuine (`valid`, `recovered_signer`, `service_signer`, `signed_fields`) |
| `POST /v1/verify` (body: the whole answer) | the same, plus whether the body matches the signed hash (`body_hash_matches`) |
| `GET /v1/signer` | `{service_signer, scheme}` |
| `GET /v1/free-tier`, `GET /v1/health`, `GET /v1/sample` | free-tier rules, status, demo addresses |
