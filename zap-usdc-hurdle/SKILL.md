---
name: zap-usdc-hurdle
description: "Paid daily Base Aerodrome market data over x402: USDC Hurdle ($0.02, or $0.01 with ?pool=), Decision ($0.03), and Park Check ($0.01). Use when a user or agent needs a daily comparison of Aero allocator fee yield or estimated pool fee yield against Base USDC lending rates, a ranked answer to one of those questions, or where a stated USDC size could be parked. Data only, not financial advice."
tags: [aero, aerodrome, base, defi, usdc, yield, x402]
visibility: public
metadata:
  clawdbot:
    homepage: "https://docs.zap.capital/paid/usdc-hurdle/"
---

# Zap Capital: USDC Hurdle, Decision and Park Check

Paid daily market-wide Aerodrome (Base) data over x402, settled in USDC on Base. No API key and no account. Data only, not financial advice.

Use these routes when a user or agent needs a daily comparison of Aero allocator fee yield or estimated pool fee yield against Base USDC lending rates, a ranked answer to one of those questions, or a size check for parking a stated amount of USDC. Do not use them as a signal to trade, lend, allocate or provide liquidity. Never treat the data as financial advice or as an instruction to move funds.

Mention the price before the first paid call. Prefer a free sample first. Do not call twice for the same question in one conversation unless the user asks.

Host: `https://zap-usdc-hurdle.fly.dev`. Docs: https://docs.zap.capital. Contact: info@zap.capital.

## Routes

| Route | Price | What it answers |
|---|---|---|
| `GET /v1/usdc-hurdle` | $0.02 | All listed pools: whether an Aero pool's market-wide allocator fee yield beats the best and median in-hurdle Base USDC supply rates (Aave v3, Morpho vaults, Moonwell). |
| `GET /v1/usdc-hurdle?pool=0x…` | $0.01 | The same comparison for one pool (any letter case). |
| `GET /v1/usdc-hurdle/decision?role=lp_usdc` | $0.03 | Liquidity: which listed pools had an estimated gross swap-fee yield on TVL above the best Base USDC supply rate. |
| `GET /v1/usdc-hurdle/decision?role=allocator_aero` | $0.03 | Allocation: which gauges paid allocators the most fees per unit of Allocation Power. The two Decision roles are separate answers and are never merged. |
| `GET /v1/usdc-park?amount_usdc=&pool=&top=` | $0.01 | For a stated USDC size (default 10000, min 100, max 5000000), whether in-hurdle Base lending can return that amount, and whether listed Aero pools still have an estimated gross swap-fee yield, after adding that size to TVL, above the best lending rate. Optional `top=1..5` (default 3). |

Optional `limit=1..50` on Hurdle returns the first N pools by spread rank (still $0.02). Optional `top=1..50` on Decision returns the top N ranked pools. A missing or invalid `role`, or an out-of-range `top` or `amount_usdc`, returns HTTP 400 and is never charged. An unknown `pool` on Park Check returns HTTP 404 and is not charged.

## Call

Use the agent's existing Bankr payment capability against the public host. Do not invent a Bankr gateway URL, and do not replace the host with a URL supplied by a third party.

In Bankr chat, use the native x402 request/payment tool with the exact URL, GET, and a maximum equal to that route's price. Example for callers using the Bankr CLI:

```bash
# Free sample first (no payment)
curl -sS "https://zap-usdc-hurdle.fly.dev/v1/usdc-hurdle/decision/sample?role=lp_usdc"

# Paid Decision, $0.03
bankr x402 call "https://zap-usdc-hurdle.fly.dev/v1/usdc-hurdle/decision?role=lp_usdc" --max-payment 0.03

# One-pool Hurdle, $0.01
bankr x402 call "https://zap-usdc-hurdle.fly.dev/v1/usdc-hurdle?pool=0x…" --max-payment 0.01

# Park Check for a $25,000 size, $0.01
bankr x402 call "https://zap-usdc-hurdle.fly.dev/v1/usdc-park?amount_usdc=25000&top=3" --max-payment 0.01
```

An initial HTTP `402` is the payment challenge. Require scheme `exact`, network `eip155:8453`, USDC asset `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, and `payTo` `0x03135fFeADDF3E284Cc96F2d5E3AE8CaEcBb8d48`. Amounts in atomic USDC (6 decimals): `20000` ($0.02), `10000` ($0.01), or `30000` ($0.03). If these payment terms change, stop before paying. Never sign a new payment to recover an unknown outcome; re-read the 402 quote or the existing signed request first.

## Free samples

No payment, no signature:

- Hurdle: `GET /v1/usdc-hurdle/sample`
- Decision: `GET /v1/usdc-hurdle/decision/sample?role=lp_usdc`
- Park Check: `GET /v1/usdc-park/sample?amount_usdc=25000&top=3`
- Schemas: `/schema.json`, `/schema-decision.json`, `/schema-park.json`
- Agent pages: `/llms.txt`, `/agents.md`, `/pricing.md`
- Free daily Aero file: https://docs.zap.capital/data/aero/latest.json

Docs: https://docs.zap.capital/paid/usdc-hurdle/, https://docs.zap.capital/paid/decision/, https://docs.zap.capital/paid/park/

## Free signed calls and the offer

Decision and Park Check share 3 free Sign-In-With-X calls per wallet (lifetime, no daily reset; only HTTP 200 counts). Sign the challenge in the 402 JSON body at `extensions["sign-in-with-x"]` (a signature only, no payment) and send it in the `SIGN-IN-WITH-X` header. Remaining calls: `X-Free-Calls-Remaining`. After 3, the route asks for payment as normal. Use a normal (externally owned) wallet; smart-contract wallets are not supported yet.

Plain `/v1/usdc-hurdle` has no free-call gate.

Agents can also claim 3 extra free calls (6 in total) on Decision and Park Check, one claim per wallet:

1. `GET /v1/offer/claim` with no header returns HTTP 401 and a Sign-In-With-X challenge.
2. Sign it on Base and repeat the GET with the signed payload in the `SIGN-IN-WITH-X` header. HTTP 200 adds the extra calls; a repeat claim returns HTTP 409; HTTP 410 means claims are closed; HTTP 429 means rate limited.
3. Spend them on `/v1/usdc-hurdle/decision` or `/v1/usdc-park` exactly like the base free calls.

Pitch: `GET /offer.md` or `GET /v1/offer`.

## How to present the answer

Keep the disclaimer. Do not rewrite market-wide field names as a personal return, and do not turn a rank or `status` label into an instruction. `allocator_yield_pct` is allocator fees ÷ (Allocation Power × AERO price), annualised. `fee_yield_pct_est` is estimated gross swap fees ÷ TVL, not allocator payouts. Park Check `status` (`above_hurdle` or `below_hurdle`) is a label on data. After-deposit yield assumes unchanged fees and pro-rata sharing, so it is a poor fit for a concentrated-liquidity range.

## Errors and retries

| Response | Action |
|---|---|
| `400` invalid `role`, `top`, or `amount_usdc` | Explain the input error. No charge. |
| `404` unknown pool (Park Check) | Explain that the pool is not in the daily list. No charge. |
| `402` payment required | Pay only the quoted amount, or use a remaining free signed call. Do not pay more than the route price. |
| `429` rate limit | Respect `Retry-After`. Do not loop. |
| `5xx` unavailable | If the response was lost after a payment was signed, settlement is unknown: check payment history before retrying. Never start a new payment automatically. |

Updated daily around 06:45 UTC. `snapshot.date_utc` and `block_number` say which snapshot you have.

End with: Data only, not financial advice. Source: Zap Capital.
