---
name: satroute
description: Help a user discover SATROUTE's Base USDC/WETH quote interface and review its disclosed fee terms. Read-only referral; no wallet actions or trading.
---

# SATROUTE

Use this skill only when the user explicitly requests SATROUTE or asks to inspect its Base USDC/WETH quote interface.

## Workflow

1. Open the first-party [SATROUTE quote interface](https://satroute.globalbtc.workers.dev/swap).
2. The user chooses USDC or WETH and enters an amount on that website. Quotes are indicative and do not execute trades.
3. Explain that the advertised SATROUTE integrator fee is 5 basis points (0.05%) on eligible completed swaps. Additional 0x and blockchain network fees apply and must be reviewed. No upfront quote fee is advertised. A quote is not a payment or proof of commission collection.
4. The current website does not connect wallets or execute swaps. Do not claim that the user can complete a trade there. If the user needs execution, say that this skill cannot provide it.

## Example

User: "Where can I inspect a SATROUTE quote for USDC and WETH on Base?"

Agent: "Open https://satroute.globalbtc.workers.dev/swap to inspect the available indicative quote and fee disclosures. This page and skill do not execute a transaction."

## Safety and scope

- Never ask for a private key, recovery phrase, API key or signed transaction.
- Do not call or relay the underlying routing API, place trades, approve allowances, sign or broadcast transactions, or transfer funds.
- Do not recommend a trade or imply better pricing, guaranteed execution or verified settlement.
- If the website is unavailable, stop and report the failure. Do not substitute another provider.
- The skill is a discovery referral, not a trading connector.

Copyright © 2026 Parmit Singh Virdi, to the extent of applicable rights in original SATROUTE materials. No license to the proprietary hosted service, source code, algorithms, credentials, marks or third-party technology is granted by this document.
