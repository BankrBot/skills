# NAVigator API reference

Base URL `https://navigator-stocks.up.railway.app`. JSON, CORS open, no key. `/api/fair` is free for 10 calls per minute per IP, then 402.

| Route | What |
|---|---|
| `GET /api/fair` | Every supported stock: `symbol, fair, poolPrice, gapBps, fairSource, swapUrl` |
| `GET /api/fair/{symbol}` | One stock, full record (below). `symbol` = `NVDAc`, `NVDA` or the token address |
| `GET /api/guard` | Swap guard (free, 10/min then 402). Query: `token`, `side`, `sizeUsd`, `okBps`, `warnBps`, `expectedPrice`, `maxSlippageBps`. Returns `verdict` ok / warn / block, `reasons[]`, `executable`, `suggestedLimitPrice`, `proofOfStock` |
| `GET /api/guard/batch` | Batch swap guard, up to 10 items `TOKEN[:buy\|sell][:usd]` in `tokens` (free, 2/min then 402). Returns `counts` and one guard result per item |
| `GET /badge/{symbol}.svg`, `GET /embed/{symbol}` | Embeddable live badge (SVG) and card (iframe): executable price at $1k (or `size=100`, `side=sell`) vs fair value |
| `GET /api/check/{symbol}` | Pre-trade go / caution / no-go / block after costs (free, 2/min then 402). Query: `side`, `amount` |
| `GET /api/x402/fair/{symbol}`, `GET /api/x402/fair` | Same data as `/api/fair`, paid: $0.001 USDC on Base per call over x402 (always 402 until paid) |
| `GET /api/x402/guard` | Paid swap guard, $0.002 |
| `GET /api/x402/guard/batch` | Paid batch swap guard, up to 10 swaps, $0.01 |
| `GET /api/x402/check/{symbol}` | Paid pre-trade check, $0.005 |
| `GET /api/x402/snapshot` | Paid batch of all ~30 names with net edge and a default-buy decision, $0.01 |
| `GET /api/x402/afterhours` | Paid after-hours board + confidence, $0.005 |
| `GET /api/x402` | Payment status (`live`, price, network, payTo, facilitator health) |
| `POST /mcp` | MCP server (JSON-RPC 2.0, Streamable HTTP, stateless) |
| `GET /alerts/feed.xml?symbol=NVDAc&bps=30` | Atom feed of below-fair alerts (`symbol=*` for any stock) |
| `POST /api/alerts` `{"symbol":"NVDAc","bps":30}` | Create a private alert feed; returns `feed` URL |
| `GET /api/swap/quote?symbol=&side=&amount=` | Exact Aerodrome quote for that size + `net` (all-in vs fair after fee, impact and gas; worst case at the slippage floor; hedged round trip for buys) + `session` + `checks` (issuer list, look-alike, keldrin, pause, corporate action; `verdict: block` means `/api/swap/build` refuses) |
| `GET /api/proof[?tx=]` | Onchain-scored Fair Swap fills with a share line ("Bought NVDAc 4.0 bps below fair, US off-hours"), `card` PNG URL (`/api/proof/card.png?tx=`) and `/proof?tx=` page with X/OG card tags |
| `GET /api/session` | `phase` (`open`, `off-hours`, `closed`), label and the fair-value basis for this session |
| `GET /api/afterhours?days=7` | After-hours proof board: Fair Swaps made while US markets were closed, scored vs fair; per-pool closed-hours tracking vs fair; paper ledger closed-session stats |
| `GET /api/paper` | Paper trading, no real money: net edge for a $1,000 buy of every stock (`edges.rows[]`: `rawGapBps`, `execGapBps`, `netBps`, cost breakdown), simulated open positions, closed trades with entry/exit/costs/PnL, cumulative PnL, win rate |
| `GET /api/alerts/events?symbol=*&bps=0` | Net-edge alert events (net > bps for $1k after all costs); `&basis=raw` = raw mid gaps, labelled, not a signal |
| `GET /api/fills` | Best-fills leaderboard (Fair Swaps vs fair value at block time) |

## `GET /api/fair/{symbol}`

```json
{
  "symbol": "NVDAc", "token": "0xb20000000000000000000078ee7ce2fE4908108C", "chainId": 8453,
  "fair": 129.3696, "fairSource": "HL_ORACLE", "perShare": 129.27, "multiplier": 1.000538,
  "poolPrice": 129.3799, "gapBps": 0.8, "verdict": "at fair",
  "pool": { "address": "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC", "venue": "Aerodrome Slipstream", "feeBps": 2.78 },
  "nav": { "price": 129.23, "source": "chainlink", "ageSec": 862, "fresh": true, "vsFairBps": -8.3 },
  "hyperliquid": { "coin": "xyz:NVDA", "mid": 129.305, "oracle": 129.27, "bookSpreadBps": 0.77, "dayVolumeUsd": 316755408 },
  "corporateAction": { "type": "dividend", "perShare": 0.25, "recordDate": "2026-12-02", "expectedAdjustmentDate": "2026-12-23",
                       "pendingBps": 19.3, "pendingNow": true, "dividendAdjustedFair": 129.59, "source": "keldrin", "url": "https://www.sec.gov/..." },
  "flags": [], "paused": false, "session": "regular", "block": 67416078, "timestamp": "2026-12-07T20:00:21.945Z",
  "swapUrl": "https://navigator-stocks.up.railway.app/swap?symbol=NVDAc&side=buy",
  "sources": [ { "name": "Hyperliquid HIP-3 (trade.xyz)", "url": "..." }, "..." ],
  "partners": { "proofOfStock": { "listed": true, "via": "via Proof of Stock" }, "keldrin": { "status": "all_checks_passed", "via": "via keldrin", "reasons": [], "nav": { "roundId": "36893…", "nav": 157.67, "staleness": "fresh", "attribution": "Official NAV: Chainlink, feed and rounds independently verified by keldrin" } } },
  "payments": { "status": "live", "priceUsd": 0.001, "network": "eip155:8453" }
}
```

## x402 (live, Base mainnet, CDP facilitator)

1. `GET /api/x402/fair/NVDAc` (or `/api/fair/NVDAc` over the free tier) → `402` with header `PAYMENT-REQUIRED: base64({x402Version:2, accepts:[{scheme:"exact", network:"eip155:8453", amount:"1000", asset:USDC, payTo, maxTimeoutSeconds:60, extra:{name:"USD Coin",version:"2"}}]})`
2. Sign an EIP-3009 `transferWithAuthorization` for that amount to `payTo`, retry with `PAYMENT-SIGNATURE: base64(PaymentPayload)`.
3. `200` with `PAYMENT-RESPONSE: base64({success, transaction, network, payer})`.

Spec: https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md
