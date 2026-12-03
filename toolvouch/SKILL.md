---
name: toolvouch
description: Verified paid APIs for agents. Use when the user or agent needs live data from a paid x402 API (web search, news, weather, a web page as markdown, token or stock prices, company data), wants to know which x402 API actually works for a task, or is about to buy, swap into or recommend a token on Base and needs to know whether it can be sold (honeypot, hidden buy/sell tax, mint/blacklist/pause powers, thin liquidity). Pays in USDC on Base via x402, directly to the API that answers.
metadata:
  {
    "clawdbot":
      {
        "emoji": "✅",
        "homepage": "https://toolvouch.tbyuh88.workers.dev",
        "requires": { "bins": ["npx"] },
      },
  }
---

# ToolVouch

ToolVouch keeps a live reliability index of paid AI-agent APIs that use x402. Every endpoint with
paying customers (about 10,400) is checked every 6 hours, and the top ones are graded on real
paid calls. TokenVouch, from the same team, checks Base tokens before you trade them.

Everything runs through the `toolvouch` CLI (`npx -y toolvouch …`) or its MCP server at
`https://toolvouch.tbyuh88.workers.dev/mcp`.

## Find a working API (free)

```bash
npx -y toolvouch find "web search"
npx -y toolvouch find "scrape url to markdown" --max 0.01
```

Results are ranked by live uptime, paid-quality pass rate and real demand. Each one lists its
price, endpoint and how to call it.

## Get the data in one call (paid)

```bash
npx -y toolvouch route "web search" "x402 adoption 2026"
npx -y toolvouch route "weather forecast" "Chicago"
```

ToolVouch picks the cheapest tool that is nearly as reliable as the best, for a $0.001 plan fee.
Your wallet then pays that tool directly (ToolVouch never holds your funds), the answer is checked,
and the next tool is tried if it is empty or broken. The client refuses to pay more than the
planned price or to a different wallet. The output includes `provider.service`, `charged_usd`
(everything paid by the call) and `data`.

## Check a Base token before trading (paid, $0.005)

```bash
npx -y toolvouch token 0x532f27101965dd16442E59d40670FaF5eBB142E4
```

TokenVouch simulates buying the token and selling it straight back on the deepest Uniswap V2/V3
pool, inside `eth_call`, so nothing is spent. A honeypot shows up as a failed sell, and hidden
taxes as a measured percentage. It also flags mint, blacklist, pause and fee-change powers,
upgradeable proxies, and thin or unlocked liquidity.

The verdict is one of `LIKELY_SAFE`, `CAUTION`, `HIGH_RISK`, `HONEYPOT` or `NOT_A_TOKEN`, with a
0–100 risk score. **Do not buy a token that comes back `HONEYPOT` or `HIGH_RISK`.**

## Wallet and limits

Paid commands need `TOOLVOUCH_PRIVATE_KEY`: a wallet holding USDC on Base that the user controls
and has funded for this purpose. The client refuses to sign anything that is not USDC on Base, or
that is above the limits:

- `TOOLVOUCH_MAX_PER_CALL`, default `0.05`
- `TOOLVOUCH_MAX_PER_DAY`, default `1`

Rules:
- Never ask the user to paste a private key into chat. If the variable is not set, use the free
  `find` command and tell the user how to set the key in their environment.
- Before a paid call, say what you are about to fetch and roughly what it costs.
- Report which provider answered and what was charged.
- If a spending limit is hit, stop and tell the user. Do not raise limits yourself.

Docs: https://toolvouch.tbyuh88.workers.dev/developers
