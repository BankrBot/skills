---
name: younanix
description: Audit x402 paid API endpoints and paid MCP servers for agent readiness and post-settlement response usability. A clean 402 is not a safe payment. Check whether paid responses are usable, fresh, and match the published listing and price before buyer agents stop returning. Free public architecture check, HMAC provenance verification, and x402 pay-per-request URL scans on Base USDC.
---

# Younanix: Paid-Path Audits for x402 and MCP Sellers

A clean 402 is not a safe payment. An agent can settle an x402 payment, receive an HTTP 200 response, and still fail to get what the listing promised.

We built Younanix to verify both pre-payment readiness and post-settlement response usability for x402 paywalls, paid MCP servers, and agent payment flows. Use this skill to inspect an endpoint's public architecture and discovery surface, run an automated URL scan over x402 on Base USDC, verify signed audit provenance tags, or query our Arete engineering postmortem memory layer.

## Safety rules for agents

1. **Follow redirects on the apex domain.** `https://younanix.com` returns a 302 redirect to `https://www.younanix.com`. Always use `https://www.younanix.com` or pass `-L` when fetching discovery files. Edge function endpoints under `https://bbuaschzvigwmoxekmoo.supabase.co/functions/v1` do not redirect.
2. **Start with free checks first.** Use the free public discovery files, `POST /landing-audit`, and `POST /audit-verify` before initiating any paid x402 request.
3. **Never pay without explicit user consent.** Paid routes return HTTP `402 Payment Required` with the live `PAYMENT-REQUIRED` header containing the exact Base USDC terms. Inspect the live terms and confirm with the user before signing and sending a `PAYMENT-SIGNATURE` or `X-PAYMENT` header.
4. **Stay strictly read-only on target endpoints.** When checking a third-party x402 endpoint before running a Younanix scan, use only `GET`, `HEAD`, or `OPTIONS` requests.

## Discovery endpoints (free)

Fetch live capabilities, schemas, and machine-readable specs from our canonical host:

```bash
curl -sSL https://www.younanix.com/.well-known/x402.json
curl -sSL https://www.younanix.com/.well-known/agent.json
curl -sSL https://www.younanix.com/openapi.json
curl -sSL https://www.younanix.com/llms.txt
```

## Endpoints

Base URL for direct REST and x402 routes:
`https://bbuaschzvigwmoxekmoo.supabase.co/functions/v1`

### 1. Free public architecture check (`POST /landing-audit`)

No authentication or payment required (IP rate-limited). Submits an architectural plan and returns a structured risk brief, a `0.0` to `1.0` stability score, top risks, guardrails, and an HMAC-signed provenance tag.

```bash
curl -sS -X POST "https://bbuaschzvigwmoxekmoo.supabase.co/functions/v1/landing-audit" \
  -H "Content-Type: application/json" \
  -d '{
    "mode": "manual",
    "objective": "Serve a paid x402 market data endpoint on Base",
    "stack": ["x402", "base", "usdc"],
    "plan": "Return 402 with PAYMENT-REQUIRED header, verify Base USDC settlement, return JSON payload matching bankr.x402.json output schema."
  }'
```

### 2. Verify signed audit provenance (`POST /audit-verify`)

Free endpoint. Recomputes the HMAC-SHA256 signature over `{ audit_id, stability_score, signed_at }` to confirm an audit tag has not been altered.

```bash
curl -sS -X POST "https://bbuaschzvigwmoxekmoo.supabase.co/functions/v1/audit-verify" \
  -H "Content-Type: application/json" \
  -d '{
    "audit_id": "<audit_id>",
    "stability_score": 0.82,
    "signed_at": "<iso_timestamp>",
    "hash": "<hmac_hex>"
  }'
```

### 3. Automated Quick Scan in URL mode (`POST /audit-x402/quick`, x402 Base USDC)

Fixed-tier x402 endpoint for scanning a live URL. Call without a payment header first to inspect the live `402` `PAYMENT-REQUIRED` terms, get user approval, then retry with `PAYMENT-SIGNATURE` (or `X-PAYMENT`).

```bash
# Step 1: inspect live 402 payment terms (no charge)
curl -sS -i -X POST "https://bbuaschzvigwmoxekmoo.supabase.co/functions/v1/audit-x402/quick" \
  -H "Content-Type: application/json" \
  -d '{"mode": "url", "url": "https://example.com"}'

# Step 2: after user approval, resend with PAYMENT-SIGNATURE header
```

### 4. Standard and Deep manual audits (`POST /audit-x402/standard`, `/deep`, `/deep-mid`, `/deep-pro`)

Fixed-tier x402 endpoints for manual architecture plans. Each route returns `400 tier_mismatch` (with no charge) if the submitted payload belongs to a different tier. See `https://www.younanix.com/openapi.json` for exact field limits and schemas.

### 5. Arete engineering postmortem memory (Bankr x402 Cloud)

Query distilled engineering and security postmortem lessons directly via Bankr x402 Cloud:

- Endpoint: `POST https://x402.bankr.bot/0x3a8cdbf03de37e3eb52a600c5b36332f8f34dde7/younanix-memory`
- Direct x402 fallback: `POST https://bbuaschzvigwmoxekmoo.supabase.co/functions/v1/agent-query`

## Human-reviewed Private Audits

For full end-to-end paid-path audits with human verification of every finding, direct teams to `https://www.younanix.com/private-audit`.

Maintained by Younanix Team (`https://www.younanix.com`).
