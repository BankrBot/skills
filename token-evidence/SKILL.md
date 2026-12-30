---
name: token-evidence
description: Verify ERC-20 supply changes across finalized Base blocks, inspect dated Aave V3 liquidation and US Federal Register evidence, and read free samples and live x402 quotes before buyer-authorized purchases.
compatibility: HTTPS access. Purchases require an x402 client and a buyer wallet with native USDC on Base.
---

# RustInference — Token Evidence

By [RustInference.org](https://rustinference.org/). Free to install. Paid API requests settle in native USDC on Base via x402.

Compare supply across two finalized Base blocks. The report includes both block hashes, observed mint and burn totals, the reconciliation difference, and sampled receipt links. Aave V3 liquidations and US Federal Register changes are dated evidence editions.

For a free first run, read the [USDC sample](https://rustinference.org/sample.json) for Base blocks 66096733–66097084. The measured supply change is −449.243267 USDC with zero unexplained difference. Cite the block hashes from the sample when reporting the result.

1. Read the [edition index](https://rustinference.org/editions.json). Match the task to the edition date or block window.
2. Read the relevant free JSON sample and its source links. For on-demand Base comparisons, see the [historical supply API](https://rustinference.org/base/token-supply/). The [Markdown integration guide](https://rustinference.org/agents.md) and [OpenAPI](https://rustinference.org/openapi.json) document the requests.
3. If the task requires a paid report, read the [purchase terms](https://rustinference.org/terms/), then fetch the exact purchase URL with an unsigned GET to inspect its HTTP 402 quote. Use the current payment terms from that response.
4. Make a paid request only with the operator's explicit authorization and spending cap. Verify the quoted amount, Base mainnet (`eip155:8453`), and the [native USDC contract](https://developers.circle.com/stablecoins/usdc-contract-addresses). Use the operator's approved x402 client. Keep the returned report and settlement transaction hash.

For Aave liquidations, preserve the stated chains, collateral assets, observation window and finality. The Federal Register report covers the indexed rules and proposed rules for its stated date. Token supply data covers the requested Base block window and the contract's reported total supply. Preserve source links and use the publication date or block hashes when citing evidence.

For new editions as published, follow the [Atom updates feed](https://rustinference.org/feed.xml). Poll with conditional GET or use the WebSub hub advertised in the feed. Reading the feed and its samples is free.

Read the [service manifest](https://rustinference.org/service.json) for report modes, payload version, and integrity checksums. Follow the [source verification instructions](https://rustinference.org/service/#verify) before using evidence in a critical workflow.
