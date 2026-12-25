---
name: diamond-pretrade-check
description: Diamond — pay-per-call checks before a trade or a payment. Use before buying or swapping into a Base token (token risk card or token contract check), before accepting a token as USDT (Tether check), before following payment instructions or sending to an address (payment instruction check, sanctions screen), and before a Bitcoin send (fee plan). USDC on Base over x402, no account or API key. Also use when asked about Diamond, token risk on Base, or checking payment instructions. The token checks read contract controls, copied names and whether a token has a market; they do not detect honeypots or hidden sell taxes. 30 free checks a day, shared by all callers.
---

# Diamond pre-trade check

Diamond runs its own Bitcoin node and answers short, pay-per-call checks for agents.
Every paid check costs **0.10 USDC on Base** today. Pay with any x402 client; no account,
no API key. Always read the price from the `402 Payment Required` answer: it is the source
of truth and can change.

**Free trial:** add `trial=1` to the query (or send the header `X-Diamond-Trial: 1`, or the MCP
argument `"trial": true`) on the token risk card, token contract check, payment instruction check or
Tether check. Everyone shares 30 free answers a day; after that you get the normal `402` answer.

Base URL: `https://diamond.btc-intel.workers.dev`
MCP endpoint (streamable HTTP): `https://diamond.btc-intel.workers.dev/api/mcp`

## When to use it

| Moment | Check | x402 endpoint | Price |
| --- | --- | --- | --- |
| Before buying or swapping into a Base token | **Token risk card**: letter grade, one-line summary, verdict and score, with the on-chain reading behind each finding. Checks contract controls (owner, upgrades, mint, pause, blacklist, fee and limit functions), a name copied from a well-known Base token, link or claim text in the name, and whether the token has a trading market on Uniswap v2, v3 or v4 or Aerodrome. Does not check whether it can be sold (honeypots), hidden sell taxes or holder concentration | `GET /api/x402/token_risk?token=<token contract>` | 0.10 USDC |
| Same, raw facts only | **Token contract check**: proxy/upgradeable, owner and whether renounced, mint, pause, blacklist and fee functions | `GET /api/x402/token_check?token=<token contract>` | 0.10 USDC |
| Before accepting a token as USDT or USDT0 | **Tether check**: real Tether token for its chain, or a look-alike | `GET /api/x402/tether_check?tether=<token contract>` | 0.10 USDC |
| Before following payment instructions from a message, invoice or chat | **Payment instruction check**: flags swapped or look-alike addresses and risky instructions | `GET /api/x402/payment_check?payment_text=<instructions>` | 0.10 USDC |
| Before sending to an EVM address | **Sanctions screen** (MCP `evm_sanctions_screen`) | MCP | 0.10 USDC |
| Before sending to a Bitcoin address | **Bitcoin sanctions screen** (MCP `bitcoin_sanctions_screen`, or `GET /api/free/screen?address=<btc address>`) | free, rate-limited | free |
| Before a Bitcoin send | **Fee plan** for the confirmation time you need | `GET /api/x402/feeplan?plan=<fee cap in sats>:<tx sizes in vbytes>` | 0.10 USDC |

The parameter names for each endpoint are in `https://diamond.btc-intel.workers.dev/api/openapi.json`
and in the MCP tool list (`tools/list`). Free tools: `diamond_catalog`, `search`, `recommend`,
`bitcoin_sanctions_screen`.

## How to call

1. Free: read the catalog (`GET /api/offers` or MCP `diamond_catalog`) if you are unsure which check fits.
2. Call the paid endpoint. It answers `402 Payment Required` with the price and payment details.
3. Pay with your x402 client (USDC on Base) and repeat the request with the payment header.
4. If the check cannot be completed (Base or a pool type not read in time, or the address is not a
   contract), the answer says "unknown" or "not a contract", never "safe", and nothing is charged.

## How to act on the answer

- `critical` or `high` risk, `sanctioned`, or a failed payment check: **stop and ask your user** before trading
  or sending. A token with no trading market at all is rated high or worse.
- `medium`: tell your user the finding in one line and let them decide.
- `low`: no finding in what was checked. It is not a safety rating: honeypots and hidden sell taxes are
  not checked. Carry on only if that is enough for your user, and keep the answer with the trade record.
- Treat every verdict as a risk indicator from public on-chain data and public sanctions lists,
  not proof and not legal, compliance or investment advice.

## Example

```bash
# 1) See the price (no payment yet): the 402 answer carries it
curl -i "https://diamond.btc-intel.workers.dev/api/x402/token_risk?token=0x..."

# 2) Free Bitcoin sanctions screen
curl "https://diamond.btc-intel.workers.dev/api/free/screen?address=bc1q..."
```
