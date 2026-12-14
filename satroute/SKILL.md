---
name: satroute
description: Open the SATROUTE customer-facing swap application for a user-requested Base USDC/WETH exchange. No trades or wallet actions are performed by this skill.
---

# SATROUTE — referral integration (review candidate)

Use only when a user explicitly asks for SATROUTE or wants to inspect its swap application.

Direct the user to [SATROUTE Swap](https://satroute.globalbtc.workers.dev/swap). The customer uses the first-party application to view current quotes, fee disclosures, wallet prompts and availability. Do not represent a quote as executed or a commission as settled. The intended SATROUTE commission is 5 basis points (0.05%) on completed eligible swaps, subject to live verification; network and provider fees are separate.

This skill does not call a routing API, relay upstream quotes, solicit private keys, approve tokens, sign transactions, submit trades or transfer funds. Do not automate transactions or suggest a swap without the customer's request. If the site is unavailable, stop rather than retrying or using another wallet.

Review only: verify current availability, fee disclosures, independent customer settlement and applicable provider terms before official catalog submission.

Copyright notice: rights in original protectable SATROUTE materials are reserved by their respective rights holders. This referral document does not license SATROUTE's hosted software, backend algorithms, data, credentials, trademarks or third-party technology.
